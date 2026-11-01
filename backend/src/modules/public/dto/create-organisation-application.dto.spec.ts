import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateOrganisationApplicationDto } from './create-organisation-application.dto';

describe('CreateOrganisationApplicationDto phone validation', () => {
  it('allows valid phone numbers including +918142592369 for contactPhone and ownerPhone', async () => {
    const validNumbers = [
      '+918142592369',
      '+1 (555) 123-4567',
      '1234567',
      '123456789012345',
      '+44-20-7946-0991',
    ];

    for (const phone of validNumbers) {
      const dto = plainToInstance(CreateOrganisationApplicationDto, {
        contactPhone: phone,
        ownerPhone: phone,
      });
      const errors = await validate(dto);
      expect(errors.filter((e) => e.property === 'contactPhone')).toHaveLength(0);
      expect(errors.filter((e) => e.property === 'ownerPhone')).toHaveLength(0);
    }
  });

  it('rejects phone numbers that exceed 20 characters', async () => {
    const dto = plainToInstance(CreateOrganisationApplicationDto, {
      contactPhone: '+1 (555) 123-456789012',
      ownerPhone: '+1 (555) 123-456789012',
    });
    const errors = await validate(dto);

    const contactError = errors.find((e) => e.property === 'contactPhone');
    expect(contactError).toBeDefined();
    expect(contactError?.constraints).toHaveProperty('maxLength');

    const ownerError = errors.find((e) => e.property === 'ownerPhone');
    expect(ownerError).toBeDefined();
    expect(ownerError?.constraints).toHaveProperty('maxLength');
  });

  it('rejects phone numbers containing letters or disallowed symbols', async () => {
    const invalidNumbers = [
      '+1-555-CALL-NOW',
      '+91814259236a',
      'phone: 1234567',
      '9876543210#123',
      '123456',
      '1234567890123456',
    ];

    for (const phone of invalidNumbers) {
      const dto = plainToInstance(CreateOrganisationApplicationDto, {
        contactPhone: phone,
        ownerPhone: phone,
      });
      const errors = await validate(dto);

      const contactError = errors.find((e) => e.property === 'contactPhone');
      expect(contactError).toBeDefined();
      expect(contactError?.constraints?.matches).toBe('Enter a valid phone number (7 to 15 digits).');

      const ownerError = errors.find((e) => e.property === 'ownerPhone');
      expect(ownerError).toBeDefined();
      expect(ownerError?.constraints?.matches).toBe('Enter a valid phone number (7 to 15 digits).');
    }
  });

  it('allows empty or missing phone numbers', async () => {
    const dtoMissing = plainToInstance(CreateOrganisationApplicationDto, {});
    const errorsMissing = await validate(dtoMissing);
    expect(errorsMissing.filter((e) => e.property === 'contactPhone')).toHaveLength(0);
    expect(errorsMissing.filter((e) => e.property === 'ownerPhone')).toHaveLength(0);

    const dtoEmpty = plainToInstance(CreateOrganisationApplicationDto, {
      contactPhone: '',
      ownerPhone: '',
    });
    const errorsEmpty = await validate(dtoEmpty);
    expect(errorsEmpty.filter((e) => e.property === 'contactPhone')).toHaveLength(0);
    expect(errorsEmpty.filter((e) => e.property === 'ownerPhone')).toHaveLength(0);
  });
});
