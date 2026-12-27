// Einkaufsquellen. Neue Quelle: Objekt mit id, name, ready(), setup, fetch(ctx) -> { offers, coverage, parts? } hinzufügen.
import { fetchShops, verifyShop } from './shopify.mjs';
import { fetchMydealz } from './mydealz.mjs';
import { fetchEbay, ebayReady } from './ebay.mjs';
import { fetchMail, mailReady } from './mail.mjs';
const yes = () => true;
export const buySources = [
  { id: 'shops', name: 'Online-Shops (Produkt-Feeds)', ready: yes, fetch: fetchShops, verify: verifyShop },
  { id: 'mydealz', name: 'mydealz (RSS, alle Kategorien)', ready: yes, fetch: fetchMydealz },
  { id: 'mail', name: 'Suchagent-Mails (Kleinanzeigen, eBay, Vinted)', ready: mailReady, fetch: fetchMail, setup: 'MAIL_USER und MAIL_PASS als Secret hinterlegen' },
  { id: 'ebay', name: 'eBay-Angebote (offizielle API)', ready: ebayReady, fetch: fetchEbay, setup: 'EBAY_CLIENT_ID und EBAY_CLIENT_SECRET als Secret hinterlegen' },
];
