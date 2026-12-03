export function generateCode(prefix = 'ZRL', digits = 4) {
  const min = Math.pow(10, digits - 1);
  const max = Math.pow(10, digits) - 1;
  return `${prefix}-${Math.floor(min + Math.random() * (max - min + 1))}`;
}

export function parseServiceOption(serviceLabel = '') {
  const priceMatch = String(serviceLabel).match(/Rp\s?([\d.]+)/i);
  const unitPrice = priceMatch
    ? parseInt(priceMatch[1].replace(/\./g, ''), 10)
    : 8000;
  const serviceName = String(serviceLabel).split(' - ')[0].trim();
  return { serviceName, unitPrice };
}
