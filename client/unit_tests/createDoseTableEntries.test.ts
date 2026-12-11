// med-helpers imports server-only modules (API calls, next/headers cookies) that are not used here
jest.mock('@/api/ehr-api', () => ({}));
jest.mock('@/lib/cookies', () => ({}));

import { createDoseTableEntries } from '@/lib/med-helpers';
import { MedAdministrations, Medication, PKDrugModel } from '@/app/utils/interfaces';

const originalConsoleLog = console.log;
beforeAll(() => {
  console.log = jest.fn();
});

afterAll(() => {
  console.log = originalConsoleLog;
});

const MED_NAME = 'Propofol';

const model = {
  Model_ID: 1,
  Model_Name: 'Test Model',
  Medication_Name: MED_NAME,
  default_model: true,
} as PKDrugModel;

type Admin = { Action: string; AdministrationInstant: string; Dose: { Value: number; Unit: string } | null };

// Minutes after a fixed start time
const at = (min: number) => new Date(Date.UTC(2026, 0, 1, 8, min)).toISOString();

const admin = (Action: string, min: number, value: number | null = 100, unit = 'mcg/kg/min'): Admin => ({
  Action,
  AdministrationInstant: at(min),
  Dose: value === null ? null : { Value: value, Unit: unit },
});

const buildMed = (admins: Admin[]): MedAdministrations => ({
  tivaMed: { Medication_Name: MED_NAME } as Medication,
  MedicationAdministrations: admins,
} as unknown as MedAdministrations);

const events = (admins: Admin[], anesthesiaEnd: Date | null = null) =>
  createDoseTableEntries(buildMed(admins), [], [model], anesthesiaEnd)?.rows.map((r) => r.event);

describe('createDoseTableEntries', () => {
  test('returns null when there are no administrations', () => {
    expect(createDoseTableEntries(buildMed([]), [], [model], null)).toBeNull();
  });

  test('returns null when no default model exists for the med', () => {
    expect(createDoseTableEntries(buildMed([admin('New Bag', 0)]), [], [], null)).toBeNull();
  });

  test('builds the table with model info and row fields', () => {
    const table = createDoseTableEntries(
      buildMed([admin('New Bag', 0, 100), admin('Rate Change', 10, 150)]), [], [model], null);
    expect(table).not.toBeNull();
    expect(table!.med).toBe(MED_NAME);
    expect(table!.model_id).toBe(1);
    expect(table!.failure_reason).toBeNull();
    expect(table!.rows[1]).toMatchObject({ event: 'Dose Change', timeSinceFirstEvent: 10, dose: 150, unit: 'mcg/kg/min' });
  });

  test('maps start, change, stop and bolus actions', () => {
    expect(events([
      admin('New Bag', 0),
      admin('Rate Change', 5, 150),
      admin('Bolus', 10, 50, 'mg'),
      admin('Stopped', 20, 0),
      admin('Given', 30, 20, 'mg'),
    ])).toEqual(['Start Infusion', 'Dose Change', 'Bolus', 'Stop Infusion', 'Bolus']);
  });

  test('treats Paused as a stop and Restarted as a new start', () => {
    expect(events([
      admin('New Bag', 0),
      admin('Paused', 10),
      admin('Restarted', 20),
    ])).toEqual(['Start Infusion', 'Stop Infusion', 'Start Infusion']);
  });

  test('ignores a stop after a pause so only one Stop Infusion is emitted', () => {
    expect(events([
      admin('New Bag', 0),
      admin('Paused', 10),
      admin('Stopped', 20, 0),
    ])).toEqual(['Start Infusion', 'Stop Infusion']);
  });

  test('ignores a stop or pause when nothing is running', () => {
    expect(events([
      admin('Stopped', 0, 0),
      admin('Paused', 5),
      admin('Bolus', 10, 50, 'mg'),
    ])).toEqual(['Bolus']);
  });

  test('treats a first rate change as the start of the infusion', () => {
    expect(events([admin('Rate Change', 0), admin('Stopped', 10, 0)])).toEqual(['Start Infusion', 'Stop Infusion']);
  });

  test('treats a first New Bag with a bolus unit as a bolus', () => {
    expect(events([admin('New Bag', 0, 50, 'mg'), admin('New Bag', 5, 100)])).toEqual(['Bolus', 'Start Infusion']);
  });

  test('skips a start event with no dose', () => {
    expect(events([admin('New Bag', 0, null), admin('Bolus', 5, 50, 'mg')])).toEqual(['Bolus']);
  });

  test('skips unknown actions', () => {
    expect(events([admin('Verified', 0), admin('New Bag', 5)])).toEqual(['Start Infusion']);
  });

  test('adds a Stop Infusion at anesthesia end when an infusion is still running', () => {
    const anesthesiaEnd = new Date(at(60));
    const table = createDoseTableEntries(buildMed([admin('New Bag', 0)]), [], [model], anesthesiaEnd);
    expect(table!.rows.map((r) => r.event)).toEqual(['Start Infusion', 'Stop Infusion']);
    expect(table!.rows[1]).toMatchObject({ time: anesthesiaEnd, timeSinceFirstEvent: 60, dose: 0, unit: 'mcg/kg/min' });
  });

  test('does not add a closing stop when the infusion was paused', () => {
    expect(events([admin('New Bag', 0), admin('Paused', 10)], new Date(at(60))))
      .toEqual(['Start Infusion', 'Stop Infusion']);
  });

  test('forces a stop row dose to 0 even when the event carries a rate', () => {
    const table = createDoseTableEntries(buildMed([admin('New Bag', 0), admin('Paused', 10, 100)]), [], [model], null);
    expect(table!.rows[1]).toMatchObject({ event: 'Stop Infusion', dose: 0 });
  });

  test('pushes a stop row with dose 0 when the event has no dose', () => {
    const table = createDoseTableEntries(
      buildMed([admin('New Bag', 0), admin('Paused', 10, null), admin('Restarted', 20)]), [], [model], null);
    expect(table!.rows.map((r) => r.event)).toEqual(['Start Infusion', 'Stop Infusion', 'Start Infusion']);
    expect(table!.rows[1]).toMatchObject({ dose: 0, unit: 'mcg/kg/min' });
  });
});
