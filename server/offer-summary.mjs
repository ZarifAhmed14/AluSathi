import { sale, allocate } from '../src/lib/income.mjs';
export function summarize(offer, lot, terms) {
  if (!Number.isFinite(offer.quantityKg) || offer.quantityKg <= 0 || offer.quantityKg > lot.quantityKg || !Number.isFinite(offer.priceKg) || offer.priceKg <= 0 || offer.priceKg > 10000 ||
      offer.cost !== null && (!Number.isFinite(offer.cost) || offer.cost < 0 || offer.cost > offer.quantityKg * offer.priceKg) ||
      offer.paymentDays !== null && (!Number.isInteger(offer.paymentDays) || offer.paymentDays < 0 || offer.paymentDays > 365) ||
      offer.collectionDate !== null && (typeof offer.collectionDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(offer.collectionDate) || Number.isNaN(Date.parse(offer.collectionDate)) || new Date(offer.collectionDate).toISOString().slice(0,10) !== offer.collectionDate)) throw new Error('Buyer terms are incomplete or invalid. Review the original reply; no sale approved.');
  const result = sale(offer.quantityKg, offer.priceKg, [offer.cost]);
  if (!result || (offer.cost !== null && result.net === null)) throw new Error('Invalid offer precision');
  const {gross, net} = result;
  const issues = [];
  if (lot.collectBy && offer.collectionDate>lot.collectBy) issues.push('Collection is after the farmer deadline.');
  if (!lot.collectBy) issues.push('Latest collection deadline requires farmer confirmation.');
  if (net === null) issues.push('Selling costs not confirmed; net proceeds unknown.');
  if (terms.minimumNetPrice == null) issues.push('Farmer minimum net price not provided.');
  if (net !== null && terms.minimumNetPrice !== null && net < terms.minimumNetPrice * offer.quantityKg) issues.push('Offer falls below the farmer minimum net price.');
  if (!offer.collectionDate) issues.push('Collection date not confirmed.');
  else if (offer.collectionDate < lot.readyDate) issues.push('Collection is before the lot is available.');
  if (offer.paymentDays === null || terms.paymentDays === null) issues.push('Payment timing requires confirmation.');
  else if (offer.paymentDays > terms.paymentDays) issues.push('Payment is later than the farmer allows.');
  return { ...offer, gross, net, remainingKg: allocate(0,lot.quantityKg,[{id:"offer",kg:offer.quantityKg}])?.remaining, issues };
}
