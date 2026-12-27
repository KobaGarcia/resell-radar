// Bricht ab, wenn im Ordner etwas anderes liegt als die beiden verschlüsselten Dateien.
import { readdirSync, readFileSync } from 'node:fs'; import { join } from 'node:path'; import { isSealed } from '../web/lib/core.js';
const dir = process.argv[2], names = readdirSync(dir).sort(); if (names.join() !== 'market.enc,state.enc' || !names.every((n) => isSealed(readFileSync(join(dir, n))))) { console.error('Ordner enthält unverschlüsselte oder unerwartete Dateien, Abbruch'); process.exit(1); } console.log('Alles verschlüsselt');
