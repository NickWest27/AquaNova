import { dlog } from '../utils/log.js';
import { idbAvailable, idbGet, idbSet } from './store.js';
import { checkLogbook, summarize } from './logbookCheck.js';
// game/saveManager.js
// Pure persistence service 
// Manages logbook files and bookshelf
// Creates snapshots FROM GameState
// Restores snapshots TO GameState
// No direct state manipulation

const BOOKSHELF_KEY = 'aquaNovaBookshelf';   // the old home of the bookshelf (localStorage); now only a fallback when IndexedDB is missing
const CHECKPOINT_KEY = 'aquaNovaCheckpoint';  // the latest autosave of the active logbook, also kept in localStorage: written at once, so it survives the app closing mid-write
// Storage (owner, 2026-11-29): the bookshelf (every logbook and its save points) lives in IndexedDB, which allows hundreds of MB instead of
// localStorage's 5 MB. IndexedDB is asynchronous, so the bookshelf is kept in memory, written a moment after each change and at once when the
// app goes to the background; the small latest checkpoint is mirrored in localStorage synchronously and wins on load if it is newer.
const SCHEMA_VERSION = 1;
const BOOTSTRAP_PATH = new URL('../data/logbooks/SeaTrials.json', import.meta.url);
const START_PATHS = { campaign: BOOTSTRAP_PATH, freeplay: new URL('../data/logbooks/FreePlay.json', import.meta.url) };   // the starting logbook for each way to start

class SaveManager {
    constructor() {
        this.gameState = null;
        this.bookshelf = [];      // Array of all available logbooks
        this.activeLogbookId = null;  // ID of currently mounted logbook (e.g, LB-SeaTrials-740816)
    }

    async init(gameStateInstance) {
        this.gameState = gameStateInstance;
        
        // Load the bookshelf (IndexedDB, or the old localStorage copy the first time)
        await this.loadBookshelf();
        
        // If no logbooks exist, bootstrap from SeaTrials.json
        if (this.bookshelf.length === 0) {
            await this.bootstrap();
        }
        
        await this.ensureBase();   // Sea Trials and Free Play are always on the shelf
        this.ensureEpoch(this.getActiveLogbook());

        // Mount the active logbook (or first available)
        await this.mountActiveLogbook();

        // Always initialize contacts, even if no logbook
        await this.gameState.initializeContacts();
        
        return true;
    }

    /** The game's calendar starts 50 years after the day the game was first started, so logbook dates never run backwards
     *  against the real clock. The date is stored on the logbook (`epoch`, midnight UTC of Day 1; the game clock starts at 06:00).
     *  A logbook from before this was kept gets one now: M.LOG-0001 and any later entries are moved onto the new calendar in order. */
    ensureEpoch(logbook) {
        if (logbook && logbook.checkpoint && Date.parse(logbook.checkpoint.timestamp) > Date.now() + 86400000) { logbook.checkpoint.timestamp = new Date().toISOString(); this.saveBookshelf(); }   // a checkpoint stamped in game time would beat every later save when synced
        if (!logbook || logbook.epoch) return;
        const now = new Date(), start = Date.UTC(now.getUTCFullYear() + 50, now.getUTCMonth(), now.getUTCDate());
        logbook.epoch = new Date(start).toISOString();
        const day1 = start + 6 * 3600 * 1000, iso = (ms) => new Date(ms).toISOString();
        const es = logbook.entries || [];
        if (es.length) {
            const real = es.slice(1).map((e) => Date.parse(e.logbook.timestamp)), base = real.length ? real[0] : 0;
            es[0].logbook.timestamp = iso(day1);
            es.slice(1).forEach((e, i) => { const t = Date.parse(e.logbook.timestamp); if (t < Date.UTC(2060, 0, 1)) e.logbook.timestamp = iso(day1 + 60000 + (t - base)); });
        }
        logbook.created = logbook.lastModified = iso(day1);
        if (logbook.checkpoint) logbook.checkpoint.timestamp = new Date().toISOString();   // checkpoints are ordered by the real clock (sync compares them), never by game time
        this.updateLogbookStats(logbook);
        this.saveBookshelf();
        dlog(`Game calendar starts ${logbook.epoch.slice(0, 10)}`);
    }

    // Bookshelf management
    async loadBookshelf() {
        let data = null;
        this.useIdb = idbAvailable();
        if (this.useIdb) {
            try { data = await idbGet('bookshelf'); } catch (e) { console.warn('IndexedDB unavailable, saving to localStorage', e); this.useIdb = false; }
        }
        if (!data) {   // first run on IndexedDB: bring the bookshelf over from localStorage (or there is none yet)
            try { const stored = localStorage.getItem(BOOKSHELF_KEY); if (stored) data = JSON.parse(stored); } catch (e) { console.error('Failed to load bookshelf:', e); }
            if (data && this.useIdb) { try { await idbSet('bookshelf', data); localStorage.removeItem(BOOKSHELF_KEY); dlog('Bookshelf moved to IndexedDB'); } catch (e) { console.warn('Could not move the bookshelf to IndexedDB', e); this.useIdb = false; } }
        }
        this.bookshelf = (data && data.logbooks) || [];
        this.activeLogbookId = (data && data.activeId) || null;
        // the mirrored checkpoint wins if it belongs to this logbook as it is now and is newer than the one in the bookshelf
        try {
            const m = JSON.parse(localStorage.getItem(CHECKPOINT_KEY) || 'null'), lb = m && this.bookshelf.find((l) => l.id === m.id);
            if (lb && m.checkpoint && (m.revision || 0) === (lb.revision || 0) && (!lb.checkpoint || Date.parse(m.checkpoint.timestamp) > Date.parse(lb.checkpoint.timestamp))) lb.checkpoint = m.checkpoint;
        } catch (e) { /* no mirror, or an old one */ }
    }

    saveBookshelf() {
        const data = { logbooks: this.bookshelf, activeId: this.activeLogbookId, lastSaved: new Date().toISOString() };
        // the latest checkpoint at once, in localStorage (small: one snapshot)
        try {
            const lb = this.getActiveLogbook();
            if (lb && lb.checkpoint) localStorage.setItem(CHECKPOINT_KEY, JSON.stringify({ id: lb.id, revision: lb.revision || 0, checkpoint: lb.checkpoint }));
            else localStorage.removeItem(CHECKPOINT_KEY);
        } catch (e) { console.warn('Could not mirror the checkpoint', e); }
        if (!this.useIdb) {   // no IndexedDB: the old way
            try { localStorage.setItem(BOOKSHELF_KEY, JSON.stringify(data)); } catch (error) { console.error('Failed to save bookshelf:', error); return false; }
            return true;
        }
        this.pending = data;
        clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => this.flush(), 50);   // a burst of changes in the same moment: one write
        return true;
    }

    /** Write the bookshelf to IndexedDB now. Resolves when it is committed (call before a reload). */
    async flush() {
        clearTimeout(this.saveTimer);
        if (!this.useIdb || !this.pending) return true;
        const data = this.pending; this.pending = null;
        try { await idbSet('bookshelf', JSON.parse(JSON.stringify(data))); return true; }   // a plain copy: the live objects keep changing while the write runs
        catch (e) { console.error('Failed to save bookshelf:', e); this.pending = this.pending || data; return false; }
    }

    /** Sea Trials and Free Play come with the game: both are on the shelf from the first start, never loaded until the Captain loads them. Only a missing one is added; none is changed. */
    async ensureBase() {
        for (const [kind, url] of Object.entries(START_PATHS)) {
            try {
                const r = await fetch(url); if (!r.ok) continue;
                const lb = await r.json(); if (!lb.id || this.bookshelf.some((l) => l.id === lb.id)) continue;
                if (this.bookshelf.some((l) => (l.kind || 'campaign') === kind && (l.campaignId === lb.campaignId))) continue;   // the same logbook under another id (a restart took its slot)
                if (!this.validateLogbook(lb)) continue;
                lb.schemaVersion = SCHEMA_VERSION; lb.created = lb.created || new Date().toISOString(); this.ensureEpoch(lb); this.bookshelf.push(lb);
            } catch (e) { console.warn('Could not add the ' + kind + ' logbook to the shelf', e); }
        }
        this.saveBookshelf();
    }

    // Bootstrap from SeaTrials.json
    async bootstrap() {
        try {
            const response = await fetch(BOOTSTRAP_PATH);
            if (!response.ok) {
                throw new Error(`Bootstrap file not found: ${response.status}`);
            }
            
            const logbook = await response.json();
            // Add JSON validation here
            if (!this.validateLogbook(logbook)) {
                throw new Error('Bootstrap logbook failed validation');
            }
            
            // Ensure the logbook has the correct structure and ID
            if (!logbook.id) {
                logbook.id = 'LB-SeaTrials-740816'; // Default SeaTrials ID
            }
            
            logbook.schemaVersion = SCHEMA_VERSION;
            if (!logbook.created) {
                logbook.created = new Date().toISOString();
            }
            
            this.bookshelf.push(logbook);
            this.activeLogbookId = logbook.id;
            this.saveBookshelf();
            
            dlog(`Bootstrapped from SeaTrials.json with ID: ${logbook.id}`);
            return true;
        } catch (error) {
                console.error('Bootstrap failed:', error);
                // Provide user-friendly fallback
                this.showFallbackOptions();
                return false;
            }
    }

    // Mount logbook to GameState
    async mountActiveLogbook() {
        const logbook = this.getActiveLogbook();
        if (!logbook) {
            console.warn('No active logbook to mount');
            return false;
        }

        // A checkpoint (autosave) is newer than any entry, so it wins
        if (logbook.checkpoint && logbook.checkpoint.gameSnapshot) {
            this.gameState.loadFromSnapshot(logbook.checkpoint.gameSnapshot);
        } else if (logbook.entries && logbook.entries.length > 0) {
            // Load the most recent entry's game snapshot if available
            const lastEntry = logbook.entries[logbook.entries.length - 1];
            if (lastEntry.gameSnapshot) {
                this.gameState.loadFromSnapshot(lastEntry.gameSnapshot);
            }
        }

        // Initialize contacts after loading snapshot
        await this.gameState.initializeContacts();

        // --- DEBUG: Contacts Info ---
        dlog('--- DEBUG: Contacts Info START ---');
        const crewContacts = this.gameState.getProperty('contacts.crew');
        const externalContacts = this.gameState.getProperty('contacts.external');
        const crewCount = Array.isArray(crewContacts) ? crewContacts.length : 0;
        const externalCount = Array.isArray(externalContacts) ? externalContacts.length : 0;
        dlog(`Crew contacts: ${crewCount}`);
        if (crewCount > 0) {
            dlog('Crew names:', crewContacts.map(c => c.name).join(', '));
        }
        dlog(`External contacts: ${externalCount}`);
        if (externalCount > 0) {
            dlog('External names:', externalContacts.map(c => c.name).join(', '));
        }
        dlog('--- DEBUG: Contacts Info END ---');

        dlog(`Mounted logbook: ${logbook.name} (${logbook.id})`);
        return true;
    }

    // Entry management - adds entries to the ACTIVE logbook
    addEntry(entryData) {
        const logbook = this.getActiveLogbook();
        if (!logbook) throw new Error('No active logbook');

        // Generate entry ID based on type and existing entries
        const entryId = entryData.id || this.generateEntryId(logbook, entryData.type);

        const entry = {
            logbook: {
                entryId: entryId,
                timestamp: entryData.timestamp || new Date().toISOString(),
                type: entryData.type || "personal_log",
                tags: entryData.tags || ["captain"],
                author: entryData.author || {
                    organization: "Aqua Nova DSV",
                    name: "Captain",
                    role: "Commanding Officer"
                },
                content: entryData.content,
                tasks: entryData.tasks || [],
                completedTasks: entryData.completedTasks || []
            },
            gameSnapshot: this.gameState.createSnapshot(),
            metadata: {
                importance: entryData.importance || "normal",
                canRevert: entryData.canRevert !== false
            }
        };

        // Add to active logbook's entries
        if (!logbook.entries) logbook.entries = [];
        logbook.entries.push(entry);
        if (entryData.canRevert !== false) {
            logbook.checkpoint = { timestamp: new Date().toISOString(), gameSnapshot: entry.gameSnapshot };   // real clock: entries carry game time, and sync picks the newest checkpoint by timestamp
        }
        
        this.updateLogbookStats(logbook);
        this.saveBookshelf(); this.flush();   // a new save point is written at once (2026-11-30)
        
        return entry;
    }

    // PED journal and tasks. Journal notes have no snapshot and are never save points.
    addJournal(entry) {
        const logbook = this.getActiveLogbook();
        if (!logbook) throw new Error('No active logbook');
        logbook.entries = logbook.entries || [];
        logbook.entries.push(entry);
        this.saveBookshelf();
        return entry;
    }

    getPedTasks() {
        const logbook = this.getActiveLogbook();
        return (logbook && logbook.pedTasks) || [];
    }

    setPedTasks(tasks) {
        const logbook = this.getActiveLogbook();
        if (!logbook) return false;
        logbook.pedTasks = tasks;
        return this.saveBookshelf();
    }

    // Exit save: overwrites one slot, never adds a logbook entry.
    saveCheckpoint() {
        const logbook = this.getActiveLogbook();
        if (!logbook) return false;
        logbook.checkpoint = { timestamp: new Date().toISOString(), gameSnapshot: this.gameState.createSnapshot() };
        return this.saveBookshelf();
    }

    revertToEntry(entryId) {
        const logbook = this.getActiveLogbook();
        if (!logbook) throw new Error('No active logbook');

        const entryIndex = logbook.entries.findIndex(e => {
            const currentId = e.logbook?.entryId;
            return currentId === entryId;
        });
        
        if (entryIndex === -1) throw new Error(`Entry ${entryId} not found`);

        const entry = logbook.entries[entryIndex];
        if (!entry.gameSnapshot) throw new Error('Entry has no snapshot');
        if (entry.metadata?.canRevert === false) throw new Error('Entry is non-revertible');

        // Revert GameState to this snapshot
        this.gameState.loadFromSnapshot(entry.gameSnapshot);
        logbook.checkpoint = null;
        
        // Remove all entries after this one, but keep journal notes (they are not save points)
        const journals = logbook.entries.slice(entryIndex + 1).filter(e => e.logbook && e.logbook.type === 'journal');
        logbook.entries = logbook.entries.slice(0, entryIndex + 1).concat(journals);
        logbook.revision = (logbook.revision || 0) + 1; // tells synced devices not to bring the removed entries back
        this.updateLogbookStats(logbook);
        this.saveBookshelf(); this.flush();   // a revert is written at once (2026-11-30)
        
        dlog(`Reverted to entry: ${entryId}`);
        return true;
    }

    /** Start the active logbook again from its very first entry (M.LOG-0001).
     *  Removes every later entry, the journal notes and the tasks, restores the first snapshot,
     *  and marks the time (`resetAt`) so synced devices drop their older notes and tasks. */
    /** Restart from the beginning with a fresh copy of the starting logbook from the game's data, so new letters and texts are used
     *  (owner, 2026-11-30: a restart kept the save's own old copy of the welcome letter). Same logbook id, so the iPhone PED stays linked;
     *  the revision goes up so synced devices drop the old entries. Falls back to resetToStart() if the data cannot be loaded. */
    async restartFresh(kind = null) {
        const old = this.getActiveLogbook();
        if (!old) throw new Error('No active logbook');
        kind = kind || old.kind || 'campaign';   // 'campaign' (Sea Trials) or 'freeplay' (Free Play: random missions); a restart keeps the logbook's own kind
        try {
            const r = await fetch(START_PATHS[kind] || BOOTSTRAP_PATH, { cache: 'no-store' }); if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const lb = await r.json(); if (!this.validateLogbook(lb)) throw new Error('Bootstrap logbook failed validation');
            // the same kind keeps the id (the iPhone PED stays linked); another kind takes its own file's id (a Sea Trials start is LB-SeaTrials-740816, not the old Mission save's id) unless that id is already on the shelf
            const fileId = lb.id;
            const there = this.bookshelf.find((l) => l.id === fileId && l.id !== old.id);
            if (kind !== (old.kind || 'campaign') && there) {   // the other kind is on the shelf already (Sea Trials and Free Play both are): it starts again from a fresh copy and the one being left stays as it is
                lb.schemaVersion = SCHEMA_VERSION; lb.created = lb.created || new Date().toISOString(); lb.revision = (there.revision || 0) + 1; lb.resetAt = new Date().toISOString(); lb.checkpoint = null; lb.pedTasks = [];
                this.bookshelf = this.bookshelf.map((l) => (l.id === there.id ? lb : l)); this.activeLogbookId = lb.id;
                this.saveBookshelf(); await this.flush(); return true;
            }
            const sameKind = (old.kind || 'campaign') === (lb.kind || 'campaign');
            lb.id = (sameKind || !fileId || this.bookshelf.some((l) => l.id === fileId && l.id !== old.id)) ? old.id : fileId; this.activeLogbookId = lb.id;
            lb.schemaVersion = SCHEMA_VERSION; lb.created = lb.created || new Date().toISOString();
            lb.revision = (old.revision || 0) + 1; lb.resetAt = new Date().toISOString(); lb.checkpoint = null; lb.pedTasks = [];
            this.bookshelf = this.bookshelf.map((l) => (l.id === old.id ? lb : l));
            this.saveBookshelf(); await this.flush();
            dlog('Logbook restarted from a fresh copy');
            return true;
        } catch (e) {
            console.warn('Fresh restart failed, resetting the saved logbook instead', e);
            this.resetToStart(); await this.flush(); return true;
        }
    }

    /** Take a logbook off the shelf. The one being played cannot be removed. */
    removeLogbook(logbookId) {
        if (logbookId === this.activeLogbookId) throw new Error('The logbook you are playing cannot be removed.');
        if (!this.bookshelf.some((b) => b.id === logbookId)) throw new Error('That logbook is not on the shelf.');
        this.bookshelf = this.bookshelf.filter((b) => b.id !== logbookId);
        this.saveBookshelf();
        return true;
    }

    resetToStart() {
        const logbook = this.getActiveLogbook();
        if (!logbook) throw new Error('No active logbook');
        const first = logbook.entries.find(e => e.logbook?.entryId === 'M.LOG-0001' && e.gameSnapshot) || logbook.entries.find(e => e.gameSnapshot);
        if (!first) throw new Error('This logbook has no starting snapshot');
        this.gameState.loadFromSnapshot(first.gameSnapshot);
        logbook.entries = [first];
        logbook.checkpoint = null;
        logbook.pedTasks = [];
        logbook.resetAt = new Date().toISOString();
        logbook.revision = (logbook.revision || 0) + 1;   // synced devices must not bring the old entries back
        this.updateLogbookStats(logbook);
        this.saveBookshelf();
        dlog('Logbook reset to M.LOG-0001');
        return true;
    }

    // Logbook selection - switches the active logbook
    async mountLogbook(logbookId) {
        const logbook = this.bookshelf.find(book => book.id === logbookId);
        if (!logbook) throw new Error(`Logbook ${logbookId} not found`);

        this.activeLogbookId = logbookId;
        this.saveBookshelf();
        
        // Load the logbook's state into GameState (its own checkpoint when it has one, else its first entry)
        await this.mountActiveLogbook();
        
        dlog(`Switched to logbook: ${logbook.name} (${logbookId})`);
        return true;
    }

    // Import/Export
    /** Read and check a logbook file without touching anything (the load screen shows this before the Captain agrees).
     *  Returns { ok, error, warnings, summary, sameId, sameCampaign } where `sameCampaign` names the copies already on the bookshelf. */
    async previewLogbook(file) {
        let text, logbook;
        try { text = await file.text(); logbook = JSON.parse(text); }
        catch (e) { return { ok: false, error: 'This file is not a logbook: it could not be read.', code: 'notlogbook' }; }
        const r = checkLogbook(logbook, { bytes: text.length });
        if (!r.ok) return r;
        this.validateLogbook(logbook);   // the same quiet fix-ups an import makes (old entry 'id' names): harmless on this throwaway copy
        const books = this.bookshelf || [];
        return { ok: true, warnings: r.warnings, summary: summarize(logbook), sameId: books.some((b) => b.id === logbook.id),
          sameCampaign: logbook.campaignId ? books.filter((b) => b.campaignId === logbook.campaignId).map((b) => ({ id: b.id, name: b.name })) : [] };
    }

    async importLogbook(file) {
        try {
            const text = await file.text();
            let logbook; try { logbook = JSON.parse(text); } catch (e) { throw new Error('This file is not a logbook: it could not be read.'); }
            const checked = checkLogbook(logbook, { bytes: text.length });
            if (!checked.ok) throw new Error(checked.error);
            this.validateLogbook(logbook);

            // Check if logbook with this ID already exists
            if (this.bookshelf.some(book => book.id === logbook.id)) {
                // Generate a new unique ID for duplicate imports
                logbook.id = this.generateUniqueId(logbook.name || 'Imported Logbook');
                logbook.name = this.getUniqueName(logbook.name || 'Imported Logbook');
            }
            
            // Ensure required fields
            if (!logbook.created) logbook.created = new Date().toISOString();
            logbook.imported = new Date().toISOString();
            logbook.schemaVersion = SCHEMA_VERSION;
            
            this.bookshelf.push(logbook);
            this.saveBookshelf();
            
            dlog(`Imported logbook: ${logbook.name} (${logbook.id})`);
            return logbook;
        } catch (error) {
            console.error('Import failed:', error);
            throw error;
        }
    }

    exportLogbook(logbookId = null) {
        const logbook = logbookId ? 
            this.bookshelf.find(book => book.id === logbookId) : 
            this.getActiveLogbook();
            
        if (!logbook) throw new Error('No logbook to export');

        try {
            // Create export data with new ID based on current date
            const exportData = JSON.parse(JSON.stringify(logbook));
            const campaignName = this.extractCampaignName(logbook.name);
            const futureDate = this.getFutureDate();
            const dateString = this.formatDateForId(futureDate);
            
            // Generate new ID for export: LB-CampaignName-YYMMDD
            exportData.id = `LB-${campaignName}-${dateString}`;
            exportData.exported = new Date().toISOString();
            exportData.originalId = logbook.id; // Keep reference to original
            
            const blob = new Blob([JSON.stringify(exportData, null, 2)], 
                { type: 'application/json' });
            const url = URL.createObjectURL(blob);

            const a = document.createElement('a');
            a.href = url;
            a.download = `${campaignName}_${dateString}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            dlog(`Exported logbook: ${exportData.id}`);
            return true;
        } catch (error) {
            console.error('Export failed:', error);
            return false;
        }
    }

    // Getters
    getActiveLogbook() {
        return this.bookshelf.find(book => book.id === this.activeLogbookId);
    }

    getBookshelf() {
        return this.bookshelf.map(book => ({
            id: book.id,
            name: book.name,
            description: book.description,
            created: book.created,
            lastModified: book.lastModified,
            entryCount: book.entries ? book.entries.length : 0,
            isActive: book.id === this.activeLogbookId
        }));
    }

    // Utility methods
    generateUniqueId(baseName) {
        const campaignName = this.sanitizeCampaignName(baseName);
        const futureDate = this.getFutureDate();
        const dateString = this.formatDateForId(futureDate);
        const timeString = this.formatTimeForId(futureDate);
        
        return `LB-${campaignName}-${dateString}-${timeString}`;
    }

    generateEntryId(logbook, entryType = 'personal_log') {
        if (!logbook.entries) logbook.entries = [];
        
        if (entryType === 'mission_log') {
            // Count existing mission logs (M.LOG-)
            const missionLogs = logbook.entries.filter(e => 
                e.logbook.entryId.startsWith('M.LOG-')
            ).length;
            return `M.LOG-${String(missionLogs + 1).padStart(4, '0')}`;
        } else {
            // Count existing personal logs (LOG-), excluding mission logs
            const personalLogs = logbook.entries.filter(e => 
                e.logbook.entryId.startsWith('LOG-') && !e.logbook.entryId.startsWith('M.LOG-')
            ).length;
            return `LOG-${String(personalLogs + 1).padStart(4, '0')}`;
        }
    }

    extractCampaignName(logbookName) {
        // Extract campaign name from logbook name, default to sanitized version
        return this.sanitizeCampaignName(logbookName || 'Campaign');
    }

    sanitizeCampaignName(name) {
        // Clean name for use in IDs - remove special chars, limit length
        return name.replace(/[^a-zA-Z0-9]/g, '').substring(0, 15) || 'Campaign';
    }

    getFutureDate() {
        // Get current date + 50 years for the game world
        const date = new Date();
        date.setFullYear(date.getFullYear() + 50);
        return date;
    }

    formatDateForId(date) {
        // Format as YYMMDD
        const yy = date.getFullYear().toString().slice(-2);
        const mm = String(date.getMonth() + 1).padStart(2, '0');
        const dd = String(date.getDate()).padStart(2, '0');
        return `${yy}${mm}${dd}`;
    }

    formatTimeForId(date) {
        // Format as HHMM for uniqueness
        const hh = String(date.getHours()).padStart(2, '0');
        const mm = String(date.getMinutes()).padStart(2, '0');
        return `${hh}${mm}`;
    }

    getUniqueName(baseName) {
        let name = baseName;
        let counter = 1;
        
        while (this.bookshelf.some(book => book.name === name)) {
            name = `${baseName} (${counter})`;
            counter++;
        }
        
        return name;
    }

    updateLogbookStats(logbook) {
        if (!logbook.statistics) logbook.statistics = {};
        
        logbook.statistics.totalEntries = logbook.entries ? logbook.entries.length : 0;
        logbook.lastModified = new Date().toISOString();
        
        if (logbook.entries && logbook.entries.length > 0) {
            logbook.statistics.firstEntry = logbook.entries[0].logbook.timestamp;
            logbook.statistics.lastEntry = logbook.entries[logbook.entries.length - 1].logbook.timestamp;
        }
    }

    validateLogbook(logbook) {
        if (!logbook || typeof logbook !== 'object') return false;
        if (!logbook.name || typeof logbook.name !== 'string') return false;
        if (logbook.entries && !Array.isArray(logbook.entries)) return false;
        
        // Validate entries structure if they exist
        if (logbook.entries) {
            for (const entry of logbook.entries) {
                if (!entry.logbook) return false;
                // Normalize old 'id' to 'entryId' if present
                if (entry.logbook.id && !entry.logbook.entryId) {
                    entry.logbook.entryId = entry.logbook.id;
                    delete entry.logbook.id;
                }
                if (!entry.logbook.entryId || !entry.logbook.timestamp) {
                    return false;
                }
            }
        }
        
        return true;
    }

    // Status and debug
    getSummary() {
        const activeLogbook = this.getActiveLogbook();
        return {
            totalLogbooks: this.bookshelf.length,
            activeLogbook: activeLogbook?.name || 'None',
            activeLogbookId: this.activeLogbookId,
            activeEntries: activeLogbook?.entries?.length || 0,
            schemaVersion: SCHEMA_VERSION
        };
    }

    // Debug method to list all logbooks
    listLogbooks() {
        dlog('=== BOOKSHELF ===');
        this.bookshelf.forEach(book => {
            const status = book.id === this.activeLogbookId ? '[ACTIVE]' : '[ARCHIVED]';
            dlog(`${status} ${book.name} (${book.id}) - ${book.entries?.length || 0} entries`);
        });
    }
}

const saveManagerInstance = new SaveManager();
export default saveManagerInstance;