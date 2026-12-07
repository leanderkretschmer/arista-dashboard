// Setzt Benutzer und Passwort für das Dashboard. Aufruf: arista-dash-passwd [benutzername]
import readline from 'node:readline';
import { writeAuth, DATA_DIR } from './auth.js';

function ask(question, hidden) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); else rl.output.write(''); };
    }
    rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a); });
  });
}

const username = process.argv[2] || (await ask('Benutzername [admin]: ', false)) || 'admin';
if (!/^[A-Za-z0-9_.-]{1,32}$/.test(username)) { console.error('Ungültiger Benutzername'); process.exit(1); }
const p1 = await ask('Neues Passwort: ', true);
const p2 = await ask('Passwort wiederholen: ', true);
if (p1 !== p2) { console.error('Die Passwörter stimmen nicht überein.'); process.exit(1); }
if (p1.length < 12) { console.error('Bitte mindestens 12 Zeichen verwenden.'); process.exit(1); }
writeAuth(username, p1);
console.log(`Gespeichert für Benutzer "${username}" in ${DATA_DIR}/auth.json. Bestehende Anmeldungen bleiben bis zum Neustart des Dienstes gültig.`);
