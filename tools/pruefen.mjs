// Prüft gespeicherte Zugangsdaten. Gibt niemals die Werte selbst aus.
import '../src/secrets.mjs'; 
const what = process.argv[2]; const fail = (m) => { console.log('  Fehler: ' + m); process.exit(1); };
if (what === 'mail') {
  const { ImapFlow } = await import('imapflow'); const c = new ImapFlow({ host: process.env.MAIL_HOST || 'imap.gmail.com', port: 993, secure: true, logger: false, auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS } }); c.on('error', () => {});
  try { await c.connect(); const s = await c.status('INBOX', { messages: true }); console.log(`  Gmail verbunden, ${s.messages} Mails im Posteingang.`); await c.logout(); } catch (e) { fail(e.authenticationFailed ? 'Gmail lehnt die Anmeldung ab. Adresse und App-Passwort pruefen.' : 'Keine Verbindung zu Gmail.'); }
} else if (what === 'nachricht') {
  const { mailOut } = await import('../src/notify.mjs');
  try { await mailOut('Resell Radar ist verbunden', 'Das ist eine Testnachricht. Hier kommen künftig deine Deals an.'); console.log('  Testmail verschickt. Schau auch im Spam-Ordner nach.'); } catch (e) { fail(e.message); }
}
