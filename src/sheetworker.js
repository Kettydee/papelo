// Reads spreadsheets away from the screen, so a damaged file can be stopped instead of freezing the app.
import * as XLSX from '@e965/xlsx';
self.onmessage = e => { try { self.postMessage({ wb: XLSX.read(e.data.data, e.data.opts) }); } catch (x) { self.postMessage({ error: String(x?.message || x) }); } };
