import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateOrganisationDto } from './update-organisation.dto';

describe('UpdateOrganisationDto contactPhone validation', () => {
  it('allows valid phone numbers (7 to 15 digits with allowed formatting characters)', async () => {
    const validNumbers = [
      '+1 (555) 123-4567',
      '+91 9876543210',
      '1234567',
      '123456789012345',
      '+44-20-7946-0991',
      '(020) 7946 0991',
    ];

    for (const phone of validNumbers) {
      const dto = plainToInstance(UpdateOrganisationDto, { contactPhone: phone });
      const errors = await validate(dto);
      expect(errors.filter((e) => e.property === 'contactPhone')).toHaveLength(0);
    }
  });

  it('rejects phone numbers that exceed 20 characters', async () => {
    const dto = plainToInstance(UpdateOrganisationDto, {
      contactPhone: '+1 (555) 123-456789012',
    });
    const errors = await validate(dto);
    const phoneError = errors.find((e) => e.property === 'contactPhone');
    expect(phoneError).toBeDefined();
    expect(phoneError?.constraints).toHaveProperty('maxLength');
  });

  it('rejects phone numbers containing letters or disallowed symbols', async () => {
    const invalidNumbers = [
      '+1-555-CALL-NOW',
      '9876543210#123',
      'phone: 1234567',
      '123456a',
      '123456',
      '1234567890123456',
    ];

    for (const phone of invalidNumbers) {
      const dto = plainToInstance(UpdateOrganisationDto, { contactPhone: phone });
      const errors = await validate(dto);
      const phoneError = errors.find((e) => e.property === 'contactPhone');
      expect(phoneError).toBeDefined();
      expect(phoneError?.constraints).toHaveProperty('matches');
    }
  });

  it('allows empty or missing phone numbers', async () => {
    // Missing (undefined)
    const dtoMissing = plainToInstance(UpdateOrganisationDto, {});
    const errorsMissing = await validate(dtoMissing);
    expect(errorsMissing.filter((e) => e.property === 'contactPhone')).toHaveLength(0);

    // Empty string
    const dtoEmpty = plainToInstance(UpdateOrganisationDto, { contactPhone: '' });
    const errorsEmpty = await validate(dtoEmpty);
    expect(errorsEmpty.filter((e) => e.property === 'contactPhone')).toHaveLength(0);
  });
});
