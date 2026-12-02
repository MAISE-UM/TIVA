'use client'
// Bolus dose units this module can convert to mg. perKg units are multiplied by patient weight.
const BOLUS_UNIT_FACTORS: {[unit: string]: {mgPerUnit: number, perKg: boolean}} = {
    'mcg': {mgPerUnit: 0.001, perKg: false},
    'mg': {mgPerUnit: 1, perKg: false},
    'mcg/kg': {mgPerUnit: 0.001, perKg: true},
    'mg/kg': {mgPerUnit: 1, perKg: true},
};

// True if cnvBolusRate can convert this unit
export function isBolusUnit(unit: string): boolean {
    return Object.prototype.hasOwnProperty.call(BOLUS_UNIT_FACTORS, unit);
}

export function cnvBolusRate(dose: number, unit: string, kg: number=0) {
    console.log('getBolusRate', dose, unit, kg)
    if (!isBolusUnit(unit)) {
        return 0;
    }
    const {mgPerUnit, perKg} = BOLUS_UNIT_FACTORS[unit];
    const factor = perKg ? mgPerUnit * kg : mgPerUnit;
    return dose * factor;
}
