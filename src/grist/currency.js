// The currency a document writes its amounts in.
//
// In Grist's document settings the currency can stay on "Local currency". Grist's own tables then go by the
// country of the document's locale, euros for Italy. A custom widget is told "USD" for every such document
// (?currency= in its address, from CustomView.ts in grist-core), so a table here showed dollars for amounts
// that Grist showed in euros (reported by a reader of anupress.com, December 2026). So the settings are read
// from the document itself.

// Countries by currency, for every locale Grist offers. They are the ones Grist uses, also where a country
// has changed its currency since: an amount should read here as it does in the table next door, and whoever
// wants another currency names it in the document settings.
const COUNTRIES = 'EUR AD AT BE CY DE EE ES FI FR GR IE IT LU ME MT NL PT SI SK|DKK DK FO GL|USD EC PR US|CHF CH LI|AED AE|AFN AF|ALL AL|AMD AM|ARS AR|AUD AU|AWG AW|AZN AZ|BAM BA|BDT BD|BGN BG|BHD BH|BOB BO|BRL BR|BTN BT|BWP BW|BYR BY|CAD CA|CDF CD|CLP CL|CNY CN|COP CO|CRC CR|CUP CU|CZK CZ|DJF DJ|DOP DO|DZD DZ|EGP EG|ERN ER|ETB ET|GBP GB|GEL GE|GHS GH|GTQ GT|HKD HK|HNL HN|HRK HR|HUF HU|IDR ID|ILS IL|INR IN|IQD IQ|IRR IR|ISK IS|JOD JO|JPY JP|KES KE|KGS KG|KHR KH|KRW KR|KWD KW|KZT KZ|LAK LA|LBP LB|LKR LK|LTL LT|LVL LV|LYD LY|MAD MA|MGA MG|MKD MK|MMK MM|MNT MN|MUR MU|MXN MX|MYR MY|NGN NG|NIO NI|NOK NO|NPR NP|NZD NZ|OMR OM|PAB PA|PEN PE|PHP PH|PKR PK|PLN PL|PYG PY|QAR QA|RON RO|RSD RS|RUB RU|RWF RW|SAR SA|SCR SC|SDG SD|SEK SE|SGD SG|SOS SO|SSP SS|SVC SV|SYP SY|THB TH|TJS TJ|TMT TM|TND TN|TOP TO|TRY TR|TWD TW|TZS TZ|UAH UA|UGX UG|UYU UY|UZS UZ|VEF VE|VND VN|XCD AG|XOF SN|YER YE|ZAR ZA|ZMK ZM|ZWL ZW';

/** The currency of the country in a locale ("it-IT" is EUR), or null for one Grist does not offer. */
export function localCurrency(locale) {
  const country = String(locale || '').split(/[-_]/).pop().toUpperCase();
  const line = COUNTRIES.split('|').find((l) => l.split(' ').indexOf(country) > 0);
  return line ? line.slice(0, 3) : null;
}

/** The currency in a document's settings, which Grist keeps as JSON text. Null when they do not say. */
export function currencyOf(settings) {
  const s = typeof settings === 'string' && settings ? JSON.parse(settings) : settings;
  const code = s?.currency || localCurrency(s?.locale);
  return /^[A-Z]{3}$/i.test(code || '') ? code.toUpperCase() : null;
}
