import { clockText, dateText, type GrowerView, type ReasonCode } from './model.ts';

export type Language = 'en' | 'hi';

const reasons: Record<ReasonCode, Record<Language, string>> = {
  OUTAGE_OVERLAP: { en: 'The pump outage overlaps the available turn.', hi: 'उपलब्ध बारी के समय पंप बंद है।' },
  INSUFFICIENT_WINDOW_AFTER_OUTAGE: { en: 'The time left after the outage is too short.', hi: 'पंप चालू होने के बाद बचा समय कम है।' },
  DEADLINE_EXCEEDED: { en: 'The requested turn cannot finish by its deadline.', hi: 'बारी तय समय तक पूरी नहीं हो सकती।' },
  EXCEEDS_PUMP_HOURS: { en: 'The requested turn needs more time than the pump is open.', hi: 'बारी के लिए पंप के उपलब्ध समय से अधिक समय चाहिए।' },
  CAPACITY_TRADEOFF: { en: 'The pump reached capacity before this deadline.', hi: 'तय समय से पहले पंप की सभी बारियाँ भर गईं।' },
};

export const growerReason = (code: ReasonCode, language: Language) => reasons[code][language];

function spokenTime(value: number, language: Language) {
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  if (language === 'hi') return minutes ? `${hours} बजकर ${minutes} मिनट` : `${hours} बजे`;
  const clockHour = hours % 12 || 12;
  return `${clockHour}${minutes ? `:${String(minutes).padStart(2, '0')}` : ''} ${hours % 24 < 12 ? 'AM' : 'PM'}`;
}

export function audioScript(view: GrowerView, language: Language) {
  const locale = language === 'hi' ? 'hi-IN' : 'en-IN';
  const date = view.date ? dateText(view.date, locale) : '';
  const deferred = view.deferredTo ? dateText(view.deferredTo, locale) : '';
  const slot = view.booking;
  const interruption = (view.outageDetails ?? view.outages.map((entry) => ({ ...entry, expectedRestore: entry.end, resolved: false }))).at(0);
  const parts = language === 'hi' ? [
    `खेत ${view.plot.name}। ${date}।`,
    deferred ? `बारी ${deferred} के लिए आगे बढ़ा दी गई है।` : view.completed ? 'बारी पूरी हो गई।' : slot ? `बारी ${spokenTime(slot.start, language)} से ${spokenTime(slot.end, language)} तक।` : `तय समय तक बारी नहीं मिली। ${view.reason ? growerReason(view.reason.code, language) : ''}`,
    interruption ? `पंप बंद होने का समय ${spokenTime(interruption.start, language)}। ${interruption.resolved ? 'चालू हुआ' : 'चालू होने का अनुमान'} ${spokenTime(interruption.expectedRestore, language)}।` : '',
  ] : [
    `Plot ${view.plot.name}. ${date}.`,
    deferred ? `Your turn was moved to ${deferred}.` : view.completed ? 'Your turn is complete.' : slot ? `Your turn is from ${spokenTime(slot.start, language)} to ${spokenTime(slot.end, language)}, India Standard Time.` : `No turn before your deadline. ${view.reason ? growerReason(view.reason.code, language) : ''}`,
    interruption ? `The outage started at ${spokenTime(interruption.start, language)}. ${interruption.resolved ? 'Power returned at' : 'Estimated restoration is'} ${spokenTime(interruption.expectedRestore, language)}.` : '',
  ];
  return parts.filter(Boolean).join(' ').slice(0, 500);
}

export function whatsApp(phone: string | undefined, message: string) {
  return `https://wa.me/${phone?.replace(/^\+/, '') ?? ''}?text=${encodeURIComponent(message)}`;
}

export function shareText(view: { name: string; date: string; range?: { start: number; end: number } }, language: Language, url: string) {
  const date = dateText(view.date, language === 'hi' ? 'hi-IN' : 'en-IN');
  const time = view.range && `${clockText(view.range.start)}–${clockText(view.range.end)} IST`;
  return language === 'hi' ? `${view.name} की पंप बारी, ${date}। ${time ?? 'तय समय तक बारी नहीं मिली।'} \n${url}`
    : `Pump turn for ${view.name}, ${date}. ${time ?? 'No turn before the deadline.'}\n${url}`;
}
