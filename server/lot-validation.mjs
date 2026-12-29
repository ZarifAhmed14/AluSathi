export const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const photoSource = value => typeof value === 'string' && value.length <= 1_400_000 &&
  (/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(value) || /^\/marketplace\/listing-photos\/potato-0[123]\.webp$/.test(value));
const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const phone = value => /^\+?[0-9]{8,15}$/.test(value || '') ? value : '';
const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;

export function validate(value, id, FARMER_LOCATIONS) {
  if (!value || value.id !== id || typeof value.district !== "string" || !(Object.hasOwn(FARMER_LOCATIONS, value.district) || value.district === "Other") || !validDay(value.readyDate) ||
    !Number.isFinite(value.quantityKg) || value.quantityKg <= 0 || value.quantityKg > 100000 ||
    !Number.isFinite(value.askingPriceKg) || value.askingPriceKg <= 0 || value.askingPriceKg > 10000 ||
    !Array.isArray(value.photos) || !value.photos.length || value.photos.length > 3 || value.photos.some(p => !photoSource(p?.src))) throw new Error('invalid');
  if (value.collectBy && (!validDay(value.collectBy) || value.collectBy<value.readyDate)) throw Error('invalid');
  const sharing = value.contactSharingEnabled === true;
  return { id, variety: text(value.variety, 60) || 'Potatoes', quantityKg: value.quantityKg, askingPriceKg: value.askingPriceKg,
    district: value.district, districtBn: FARMER_LOCATIONS[value.district]?.bn || "অন্য জেলা", upazila: text(value.upazila, 60), readyDate: value.readyDate,
    collectBy:value.collectBy || null, packaging:text(value.packaging,60),
    transport:['buyer','farmer','shared'].includes(value.transport)?value.transport:null,
    farmerName: text(value.farmerName, 100), notes: text(value.notes, 300), storageDescription: text(value.storageDescription, 200),
    condition: ['harvested','cold-storage','unharvested'].includes(value.condition) ? value.condition : 'unknown',
    purpose: ['table','seed','processing'].includes(value.purpose) ? value.purpose : 'unknown',
    contactSharingEnabled: sharing, phone: sharing ? phone(value.phone) : '', whatsapp: sharing ? phone(value.whatsapp) : '',
    photos: value.photos.map(p => ({ src: p.src })), updatedAt: new Date().toISOString(), sample: false };
}
