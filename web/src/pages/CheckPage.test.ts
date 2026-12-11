import { describe, expect, it } from 'vitest';
import { sampleInput } from '../assessment';
import { draftFromInput, emptyDraft, toInput, validateStep, waistInCm } from './CheckPage';

const sample = draftFromInput(sampleInput);

describe('validateStep', () => {
  it('requires the basics on step 1', () => {
    const e = validateStep(1, emptyDraft);
    expect(Object.keys(e).sort()).toEqual(['age', 'height_cm', 'sex', 'weight_kg']);
  });
  it('checks ranges', () => {
    expect(validateStep(1, { ...sample, age: '12' }).age).toBeTruthy();
    expect(validateStep(1, { ...sample, weight: '900' }).weight_kg).toBeTruthy();
    expect(validateStep(1, sample)).toEqual({});
  });
  it('validates feet and inches', () => {
    expect(validateStep(1, { ...sample, heightUnit: 'ft', feet: '5', inches: '7' })).toEqual({});
    expect(validateStep(1, { ...sample, heightUnit: 'ft', feet: '2', inches: '0' }).height_cm).toBeTruthy();
  });
  it('requires both BP numbers or neither, and diastolic below systolic', () => {
    expect(validateStep(2, { ...sample, systolic: '120', diastolic: '' }).diastolic).toBeTruthy();
    expect(validateStep(2, { ...sample, systolic: '', diastolic: '80' }).systolic).toBeTruthy();
    expect(validateStep(2, { ...sample, systolic: '80', diastolic: '120' }).diastolic).toBeTruthy();
    expect(validateStep(2, { ...sample, systolic: '', diastolic: '', bpUnknown: true })).toEqual({});
  });
  it('requires BP numbers or the unknown tick', () => {
    const e = validateStep(2, { ...sample, systolic: '', diastolic: '', bpUnknown: false });
    expect(e.systolic).toBe("Enter your BP, or tick 'I don't know'");
  });
  it('validates waist in the chosen unit', () => {
    expect(validateStep(1, { ...sample, waistUnit: 'in', waist: '34' })).toEqual({});
    expect(validateStep(1, { ...sample, waistUnit: 'in', waist: '90' }).waist_cm).toBe('Waist should be between 16 and 79 in.');
    expect(validateStep(1, { ...sample, waistUnit: 'in', waist: '10' }).waist_cm).toContain(' in.');
    expect(validateStep(1, { ...sample, waistUnit: 'cm', waist: '300' }).waist_cm).toContain(' cm.');
    expect(validateStep(1, { ...sample, waistUnit: 'cm', waist: '' })).toEqual({});
  });
  it('requires total and HDL when lab values are entered, with hdl < total', () => {
    expect(validateStep(2, { ...sample, labOpen: true })).toEqual({});
    expect(validateStep(2, { ...sample, labOpen: true, ldl: '120' })).toHaveProperty('total');
    expect(validateStep(2, { ...sample, labOpen: true, total: '180', hdl: '200' }).hdl).toBeTruthy();
    expect(validateStep(2, { ...sample, labOpen: true, total: '200', hdl: '45' })).toEqual({});
  });
  it('requires a choice on steps 3 and 4', () => {
    expect(Object.keys(validateStep(3, emptyDraft))).toHaveLength(5);
    expect(Object.keys(validateStep(4, emptyDraft))).toHaveLength(6);
  });
});

describe('toInput', () => {
  it('round-trips the sample', () => {
    expect(toInput(sample)).toEqual(sampleInput);
  });
  it('sends null BP when unknown and null lab when the section is empty', () => {
    const out = toInput({ ...sample, bpUnknown: true, systolic: '', diastolic: '', labOpen: true });
    expect(out.systolic).toBeNull();
    expect(out.diastolic).toBeNull();
    expect(out.lab).toBeNull();
  });
  it('converts waist inches to cm, 1 decimal', () => {
    expect(waistInCm({ ...sample, waistUnit: 'in', waist: '34' })).toBe(86.4);
    expect(toInput({ ...sample, waistUnit: 'in', waist: '34' }).waist_cm).toBe(86.4);
    expect(toInput({ ...sample, waistUnit: 'cm', waist: '90' }).waist_cm).toBe(90);
    expect(toInput({ ...sample, waist: '' }).waist_cm).toBeNull();
  });
  it('shows prefilled waist in inches', () => {
    expect(sample.waistUnit).toBe('in');
    expect(sample.waist).toBe('37.8');
  });
  it('builds lab values and converts feet/inches', () => {
    const out = toInput({ ...sample, labOpen: true, total: '200', hdl: '45', ldl: '', triglycerides: '150', heightUnit: 'ft', feet: '5', inches: '7' });
    expect(out.lab).toEqual({ total: 200, hdl: 45, ldl: null, triglycerides: 150 });
    expect(out.height_cm).toBe(170);
  });
});
