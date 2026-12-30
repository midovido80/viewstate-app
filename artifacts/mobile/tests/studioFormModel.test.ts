import assert from 'node:assert/strict';
import test from 'node:test';
import { completedBudget } from '../services/requiredMatchingFields';
import {
  buildStudioProperty,
  buildStudioRequirement,
  createStudioFormValues,
  isStudioProperty,
  isStudioRequirement,
  readStudioProperty,
  readStudioRequirement,
  validateStudioForm,
  getStudioBathroomConfirmationCase,
} from '@/services/studioFormModel';
test('H3 Studio prices, budgets and budget completion agree on grouped amounts', () => {
  for (const text of ['250,000', '٢٥٠٬٠٠٠']) {
    const offered = {...createStudioFormValues('offered', 'sale'), locationAreaId: 'salmiya', price: text};
    const property = buildStudioProperty(offered, '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222');
    assert.equal(property.activeOffer.transaction === 'sale' ? property.activeOffer.salePrice.amount : undefined, 250000);
    const wanted = {...createStudioFormValues('wanted', 'sale'), preferredAreaMode: 'all_kuwait' as const, budgetMaximum: text};
    const requirement = buildStudioRequirement(wanted, '11111111-1111-4111-8111-111111111111', undefined);
    assert.equal(requirement.budget.maximum, 250000);
  }
  assert.equal(completedBudget('1,250', '2,000', false), true);
  assert.equal(completedBudget('2,000', '1,250', false), false);
  assert.equal(completedBudget('', '٢٥٠٬٠٠٠', false), true);
});
import { isPropertyFormFieldApplicable } from '@/services/propertyFormCatalog';
import {
  getStudioCatalogField,
  getStudioCatalogChoiceLabel,
  getStudioCatalogFieldLabel,
  isStudioCatalogFieldApplicable,
  STUDIO_FORM_CATALOG,
  STUDIO_FORM_FIELD_ORDER,
} from '@/services/studioCatalog';

test('STRUCTURAL: Studio-only facts are hidden from generic apartments without a Studio subtype', () => {
  for (const field of ['studioRoomCount', 'hasKitchen', 'hasHall', 'hasParking'] as const) {
    assert.equal(isPropertyFormFieldApplicable(field, 'apartment'), false);
    assert.equal(isPropertyFormFieldApplicable(field, 'apartment', undefined, 'studio'), true);
  }
});

test('REGRESSION: the reported Offered Studio values pass review validation', () => {
  const values = {
    ...createStudioFormValues('offered', 'rent'),
    locationAreaId: 'salmiya',
    price: '1200',
    rentalPeriodId: 'monthly' as const,
    areaSquareMeters: '40',
    floorNumber: '2',
    description: 'Studio test notes',
    privateNotes: 'Private showing note',
    mapsLink: 'https://maps.google.com/?q=29.3759,47.9774',
  };
  assert.deepEqual(validateStudioForm(values), { ok: true, errors: [] });
  const property = buildStudioProperty(values, '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222');
  assert.equal(property.core.locationArea.id, 'salmiya');
  assert.equal(property.activeOffer.transaction === 'rent' ? property.activeOffer.rentalPrice.amount : 0, 1200);
  assert.equal(property.typeDetails?.propertyType === 'apartment' ? property.typeDetails.builtUpAreaSquareMeters : undefined, 40);
  assert.equal(property.locationEnrichment?.mapsLink?.value, values.mapsLink);
});

test('STRUCTURAL: the shared Studio catalog bounds applicability, order, labels, and mode-specific quick picks', () => {
  assert.deepEqual(STUDIO_FORM_FIELD_ORDER.offered.slice(0, 4), [
    'transaction',
    'locationAreaId',
    'price',
    'rentalPeriodId',
  ]);
  assert.deepEqual(STUDIO_FORM_FIELD_ORDER.wanted.slice(0, 4), [
    'locationAreaId',
    'budgetMinimum',
    'budgetMaximum',
    'rentalPeriodId',
  ]);
  assert.equal(STUDIO_FORM_FIELD_ORDER.wanted.includes('transaction'), false);
  assert.deepEqual(getStudioCatalogFieldLabel('areaSquareMeters', 'offered'), [
    'Actual Studio area (m²)', 'مساحة الاستوديو الفعلية (م²)',
  ]);
  assert.deepEqual(getStudioCatalogFieldLabel('areaSquareMeters', 'wanted'), [
    'Minimum Studio area (m²)', 'الحد الأدنى لمساحة الاستوديو (م²)',
  ]);
  assert.equal(isStudioCatalogFieldApplicable('price', 'offered'), true);
  assert.equal(isStudioCatalogFieldApplicable('price', 'wanted'), false);
  assert.equal(isStudioCatalogFieldApplicable('budgetMinimum', 'offered'), false);
  assert.equal(isStudioCatalogFieldApplicable('budgetMinimum', 'wanted'), true);
  assert.equal(isStudioCatalogFieldApplicable('bathrooms', 'offered'), true);
  assert.equal(isStudioCatalogFieldApplicable('mapsLink', 'wanted'), false);
  assert.equal(getStudioCatalogField('studioRoomCount').fixedValue, '1');
  assert.equal(isStudioCatalogFieldApplicable('rentalPeriodId', 'offered', 'rent'), true);
  assert.equal(isStudioCatalogFieldApplicable('rentalPeriodId', 'offered', 'sale'), false);
  assert.deepEqual(getStudioCatalogField('bathrooms').fixedValue, '1');
  assert.equal(STUDIO_FORM_CATALOG.some(field =>
    [
      'bedroomCount',
      'masterBedroomsMinimum',
      'unitCount',
      'apartmentCount',
      'shopCount',
      'officeCount',
    ].includes(field.id),
  ), false);

  for (const field of ['kitchen', 'hall', 'parking'] as const) {
    const definition = getStudioCatalogField(field);
    assert.equal(definition.quickPicks?.length, 2);
    assert.equal(definition.untouchedValues?.offered, 'unknown');
    assert.equal(definition.untouchedValues?.wanted, 'not_important');
    assert.deepEqual(definition.quickPicks?.map(choice => choice.modeValues.offered), ['yes', 'no']);
    assert.deepEqual(definition.quickPicks?.map(choice => choice.modeValues.wanted), ['required', 'must_not_have']);
  }
  const transactionPicks = getStudioCatalogField('transaction').quickPicks!;
  assert.deepEqual(
    getStudioCatalogChoiceLabel(transactionPicks[1], 'offered'),
    ['Sale', 'للبيع'],
  );
  assert.deepEqual(
    getStudioCatalogChoiceLabel(transactionPicks[1], 'wanted'),
    ['Buy', 'للشراء'],
  );
});

test('BEHAVIOR: Wanted Studio uses the prior transaction as its saved purpose without a second selector', () => {
  const rent = buildStudioRequirement({
    ...createStudioFormValues('wanted', 'rent'),
    preferredAreaMode: 'all_kuwait',
    budgetMinimum: '0',
    budgetMaximum: '800',
  }, '11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333');
  const purchase = buildStudioRequirement({
    ...createStudioFormValues('wanted', 'sale'),
    preferredAreaMode: 'all_kuwait',
    budgetMinimum: '0',
    budgetMaximum: '120000',
  }, '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333');
  assert.equal(rent.purpose, 'rent');
  assert.equal(rent.seekerId, '33333333-3333-4333-8333-333333333333');
  assert.equal(purchase.purpose, 'buy');
  assert.equal(purchase.seekerId, '33333333-3333-4333-8333-333333333333');
});

test('BEHAVIOR: offered Studio builder writes canonical facts, private map metadata, and reads back', () => {
  const values = {
    ...createStudioFormValues('offered', 'rent'),
    locationAreaId: 'salmiya',
    price: '250',
    rentalPeriodId: 'daily' as const,
    areaSquareMeters: '34',
    bathrooms: '1',
    floorNumber: '4',
    kitchen: 'yes' as const,
    hall: 'no' as const,
    parking: 'unknown' as const,
    mapsLink: 'https://www.google.com/maps/place/Kuwait',
    privateNotes: 'Call before visiting',
    description: 'Bright studio',
  };
  assert.equal(validateStudioForm(values).ok, true);
  const property = buildStudioProperty(values, 'property-1', 'offer-1');
  assert.equal(property.core.id, 'property-1');
  assert.equal(property.activeOffer.id, 'offer-1');
  assert.equal(isStudioProperty(property), true);
  assert.deepEqual(property.typeDetails, {
    propertyType: 'apartment',
    apartmentSubtype: 'studio',
    studioRoomCount: 1,
    builtUpAreaSquareMeters: 34,
    bathroomCount: 1,
    floorNumber: 4,
    hasKitchen: true,
    hasHall: false,
  });
  assert.equal(property.activeOffer.transaction, 'rent');
  assert.equal(property.activeOffer.transaction === 'rent' ? property.activeOffer.rentalPeriodId : '', 'daily');
  assert.equal(property.locationEnrichment?.mapsLink?.privacy.classification, 'exact_location');
  assert.equal(property.core.privateNotes?.value, 'Call before visiting');
  assert.equal(property.core.privateNotes?.privacy.classification, 'private_notes');
  assert.deepEqual(readStudioProperty(property), values);
});

test('BEHAVIOR: wanted Studio builder uses native limits and feature preferences without aliases', () => {
  const values = {
    ...createStudioFormValues('wanted', 'rent'),
    preferredAreaMode: 'all_kuwait' as const,
    budgetMinimum: '100',
    budgetMaximum: '500',
    areaSquareMeters: '30',
    bathrooms: '1',
    floorNumber: '2',
    kitchen: 'must_not_have' as const,
    hall: 'required' as const,
    parking: 'not_important' as const,
    description: 'Near work',
  };
  assert.equal(validateStudioForm(values).ok, true);
  const requirement = buildStudioRequirement(
    values,
    '11111111-1111-4111-8111-111111111111',
    'seeker-1',
  );
  assert.equal(isStudioRequirement(requirement), true);
  assert.equal(requirement.preferredAreaMode, 'all_kuwait');
  assert.deepEqual(requirement.preferredAreaIds, []);
  assert.equal(requirement.bathroomsMinimum, 1);
  assert.equal('studioMapsLink' in requirement, false);
  assert.deepEqual(requirement.catalogPreferences, [
    { field: 'apartmentSubtype', kind: 'choice', value: 'studio' },
    { field: 'builtUpAreaSquareMeters', kind: 'number', comparison: 'minimum', value: 30 },
    { field: 'floorNumber', kind: 'number', comparison: 'exact', value: 2 },
    { field: 'hasKitchen', kind: 'feature', value: false },
    { field: 'hasHall', kind: 'feature', value: true },
  ]);
  assert.equal('bedroomsMinimum' in requirement, false);
  assert.equal(requirement.catalogPreferences?.some(item => item.field === 'bathroomCount'), false);
  assert.deepEqual(readStudioRequirement(requirement), values);
});

test('BEHAVIOR: Wanted Studio ignores legacy exact-location input and never projects it', () => {
  const values = {
    ...createStudioFormValues('wanted', 'rent'),
    preferredAreaMode: 'all_kuwait' as const,
    budgetMinimum: '0',
    budgetMaximum: '500',
    mapsLink: 'https://maps.app.goo.gl/kuwait-studio',
  };
  const requirement = buildStudioRequirement(values, '11111111-1111-4111-8111-111111111112', 'seeker-1');
  assert.equal('studioMapsLink' in requirement, false);
  assert.equal(requirement.catalogPreferences?.some(preference => preference.field.includes('maps')), false);
  assert.equal(readStudioRequirement(requirement).mapsLink, '');
  assert.equal(validateStudioForm({ ...values, mapsLink: 'https://attacker.example/coordinates' }).ok, true);
});

test('BEHAVIOR: Studio validation rejects noncanonical locations and invalid map links', () => {
  const values = {
    ...createStudioFormValues('offered', 'sale'),
    locationAreaId: 'not-an-area',
    price: '0',
    mapsLink: 'https://maps.example/private',
  };
  const validation = validateStudioForm(values);
  assert.equal(validation.ok, false);
  assert.ok(validation.errors.some(error => error.field === 'locationAreaId' && error.code === 'invalid_area'));
  assert.ok(validation.errors.some(error => error.field === 'mapsLink' && error.code === 'invalid_location_link'));
});

test('BEHAVIOR: legacy Studio records are recognized without treating bedroomCount as open-room count', () => {
  const property = {
    core: { id: 'legacy', propertyType: 'apartment' as const, locationArea: { id: 'salmiya' } },
    activeOffer: {
      id: 'legacy-offer',
      propertyCoreId: 'legacy',
      transaction: 'sale' as const,
      salePrice: { amount: 100, currencyCode: 'KWD' },
    },
    typeDetails: {
      propertyType: 'apartment' as const,
      apartmentSubtype: 'studio' as const,
      bedroomCount: 1,
      hasBalcony: true,
      hasElevator: true,
    },
  };
  assert.equal(isStudioProperty(property), true);
  const values = readStudioProperty(property);
  assert.equal(values.areaSquareMeters, '');
  assert.equal('amenities' in values, false);
  assert.equal(values.kitchen, 'unknown');
});

test('BEHAVIOR: Offered Studio sale and rent combinations build and read back', () => {
  const rentPeriods = ['daily', 'monthly', 'yearly'] as const;
  for (const transaction of ['sale', 'rent'] as const) {
    const periods = transaction === 'rent' ? rentPeriods : ['monthly'] as const;
    for (const rentalPeriodId of periods) {
      const values = {
        ...createStudioFormValues('offered', transaction),
        locationAreaId: 'salmiya',
        price: '250',
        rentalPeriodId,
        areaSquareMeters: '34',
        bathrooms: '1',
        floorNumber: '4',
        kitchen: 'yes' as const,
        hall: 'no' as const,
        parking: 'unknown' as const,
      };
      const property = buildStudioProperty(values, `studio-${transaction}-${rentalPeriodId}`, `offer-${transaction}-${rentalPeriodId}`);
      assert.equal(property.activeOffer.transaction, transaction);
      if (transaction === 'rent') {
        assert.equal(property.activeOffer.transaction === 'rent' ? property.activeOffer.rentalPeriodId : undefined, rentalPeriodId);
      } else {
        assert.equal('rentalPeriodId' in property.activeOffer, false);
      }
      assert.deepEqual(readStudioProperty(property), values);
      assert.equal('hasBalcony' in (property.typeDetails ?? {}), false);
      assert.equal('hasElevator' in (property.typeDetails ?? {}), false);
    }
  }
});

test('BEHAVIOR: Wanted Studio buy and rent combinations round-trip both area scopes and rental cadences', () => {
  const rentPeriods = ['daily', 'monthly', 'yearly'] as const;
  for (const transaction of ['sale', 'rent'] as const) {
    const periods = transaction === 'rent' ? rentPeriods : ['monthly'] as const;
    for (const preferredAreaMode of ['specific_areas', 'all_kuwait'] as const) {
      for (const rentalPeriodId of periods) {
        const values = {
          ...createStudioFormValues('wanted', transaction),
          preferredAreaMode,
          preferredAreaIds: preferredAreaMode === 'specific_areas' ? ['salmiya'] : [],
          budgetMinimum: '0',
          budgetMaximum: '500',
          rentalPeriodId,
          areaSquareMeters: '',
          bathrooms: '1',
          floorNumber: '',
          kitchen: 'not_important' as const,
          hall: 'must_not_have' as const,
          parking: 'required' as const,
        };
        const requirement = buildStudioRequirement(
          values,
          '22222222-2222-4222-8222-222222222222',
          'seeker-studio-matrix',
        );
        assert.equal(requirement.id, '22222222-2222-4222-8222-222222222222');
        assert.equal(requirement.seekerId, 'seeker-studio-matrix');
        assert.equal(requirement.purpose, transaction === 'sale' ? 'buy' : 'rent');
        assert.equal(requirement.preferredAreaMode, preferredAreaMode);
        assert.deepEqual(
          requirement.preferredAreaIds,
          preferredAreaMode === 'specific_areas' ? ['salmiya'] : [],
        );
        if (transaction === 'rent') {
          assert.equal(requirement.purpose === 'rent' ? requirement.rentalPeriodId : undefined, rentalPeriodId);
        } else {
          assert.equal('rentalPeriodId' in requirement, false);
        }
        assert.deepEqual(readStudioRequirement(requirement), values);
      }
    }
  }
});

test('BEHAVIOR: Studio bathroom is fixed at one while explicit false and zero floor remain distinct', () => {
  const base = {
    ...createStudioFormValues('offered', 'sale'),
    locationAreaId: 'salmiya',
    price: '1',
    areaSquareMeters: '',
    bathrooms: '1',
    floorNumber: '0',
    kitchen: 'no' as const,
    hall: 'unknown' as const,
    parking: 'no' as const,
  };
  assert.equal(validateStudioForm(base).ok, true);
  const property = buildStudioProperty(base, 'studio-zero-facts', 'offer-zero-facts');
  assert.deepEqual(property.typeDetails, {
    propertyType: 'apartment',
    apartmentSubtype: 'studio',
    studioRoomCount: 1,
    bathroomCount: 1,
    floorNumber: 0,
    hasKitchen: false,
    hasParking: false,
  });
  assert.deepEqual(readStudioProperty(property), base);

  assert.equal(validateStudioForm({ ...base, price: '0' }).ok, false, 'Offered price zero is invalid');
  assert.equal(validateStudioForm({ ...base, areaSquareMeters: '0' }).ok, false, 'A supplied zero area is invalid');
  assert.equal(validateStudioForm({ ...base, bathrooms: '' }).ok, false, 'New Studio forms require the fixed one-bathroom template');
});

test('BEHAVIOR: read/edit preserves legacy missing, zero, and explicit false bathroom/kitchen facts', () => {
  const legacyProperty = (bathroomCount: number | undefined, hasKitchen: boolean | undefined) => ({
    core: { id: 'legacy-bathroom', propertyType: 'apartment' as const, locationArea: { id: 'salmiya' } },
    activeOffer: {
      id: 'legacy-bathroom-offer',
      propertyCoreId: 'legacy-bathroom',
      transaction: 'sale' as const,
      salePrice: { amount: 100, currencyCode: 'KWD' },
    },
    typeDetails: {
      propertyType: 'apartment' as const,
      apartmentSubtype: 'studio' as const,
      studioRoomCount: 1 as const,
      ...(bathroomCount !== undefined ? { bathroomCount } : {}),
      ...(hasKitchen !== undefined ? { hasKitchen } : {}),
    },
  });

  for (const [bathroomCount, expectedText, confirmationCase] of [
    [undefined, '', 'missing'],
    [0, '0', 'zero'],
  ] as const) {
    const property = legacyProperty(bathroomCount, false);
    const values = readStudioProperty(property);
    assert.equal(values.bathrooms, expectedText);
    assert.equal(values.kitchen, 'no');
    assert.equal(getStudioBathroomConfirmationCase(values), confirmationCase);
    const saved = buildStudioProperty({
      ...values,
      description: 'Edited without changing the legacy bathroom value',
    }, 'legacy-bathroom', 'legacy-bathroom-offer');
    assert.equal(saved.typeDetails?.propertyType === 'apartment'
      ? saved.typeDetails.bathroomCount
      : undefined, bathroomCount);
    assert.equal(saved.typeDetails?.propertyType === 'apartment'
      ? saved.typeDetails.hasKitchen
      : undefined, false);
    const replacingWithoutConfirmation = { ...values, bathrooms: '1' };
    assert.equal(validateStudioForm(replacingWithoutConfirmation).errors
      .some(error => error.field === 'bathrooms'), true);
    const confirmedReplacement = {
      ...replacingWithoutConfirmation,
      legacyBathroomConfirmed: true,
    };
    assert.equal(validateStudioForm(confirmedReplacement).ok, true);
    const replaced = buildStudioProperty(
      confirmedReplacement,
      'legacy-bathroom',
      'legacy-bathroom-offer',
    );
    assert.equal(replaced.typeDetails?.propertyType === 'apartment'
      ? replaced.typeDetails.bathroomCount
      : undefined, 1);
  }

  const unknownKitchen = readStudioProperty(legacyProperty(undefined, undefined));
  assert.equal(unknownKitchen.kitchen, 'unknown');
  assert.equal(unknownKitchen.bathrooms, '');
});

test('BEHAVIOR: wanted budgets and blank optional criteria distinguish valid zero from invalid ranges', () => {
  const base = {
    ...createStudioFormValues('wanted', 'sale'),
    preferredAreaMode: 'all_kuwait' as const,
    preferredAreaIds: [] as readonly string[],
    budgetMinimum: '0',
    budgetMaximum: '0',
  };
  assert.equal(validateStudioForm(base).ok, false, 'Zero is not a completed budget; choose Open budget explicitly');
  const usable = { ...base, budgetMaximum: '500' };
  const zeroBudget = buildStudioRequirement(usable, '33333333-3333-4333-8333-333333333333', 'seeker-zero-budget');
  assert.deepEqual(zeroBudget.budget, { minimum: 0, maximum: 500, currencyCode: 'KWD' });
  assert.equal(readStudioRequirement(zeroBudget).areaSquareMeters, '');
  assert.equal(readStudioRequirement(zeroBudget).bathrooms, '1');
  assert.equal(readStudioRequirement(zeroBudget).floorNumber, '');
  assert.equal('preferredAmenities' in zeroBudget, false);
  assert.equal('amenities' in readStudioRequirement(zeroBudget), false);
  assert.equal(validateStudioForm({ ...base, budgetMinimum: '', budgetMaximum: '0' }).ok, false);
  assert.equal(validateStudioForm({ ...base, budgetMinimum: '10', budgetMaximum: '9' }).ok, false);
  assert.equal(validateStudioForm({ ...base, areaSquareMeters: '0' }).ok, false);
});

test('BEHAVIOR: legacy Balcony and Elevator criteria reopen and survive new saves', () => {
  const legacyRequirement = {
    id: '55555555-5555-4555-8555-555555555555',
    seekerId: 'seeker-legacy',
    propertyType: 'apartment' as const,
    purpose: 'buy' as const,
    preferredAreaIds: [],
    preferredAreaMode: 'all_kuwait' as const,
    budget: { minimum: 10, maximum: 20, currencyCode: 'KWD' },
    notes: '',
    preferredAmenities: ['balcony', 'elevator'] as const,
    catalogPreferences: [{ field: 'apartmentSubtype', kind: 'choice', value: 'studio' }] as const,
  };
  assert.equal(isStudioRequirement(legacyRequirement), true);
  const values = readStudioRequirement(legacyRequirement);
  assert.equal('amenities' in values, false);

  const saved = buildStudioRequirement({
    ...values,
    description: 'Updated without unrelated amenities',
  }, legacyRequirement.id, legacyRequirement.seekerId);
  assert.deepEqual(saved.preferredAmenities, ['elevator', 'balcony']);
  assert.equal(values.amenitySelections?.hasBalcony, 'required');
  assert.equal(values.amenitySelections?.hasElevator, 'required');
});

test('BEHAVIOR: invalid canonical areas and Maps links produce field-specific validation codes', () => {
  const offered = {
    ...createStudioFormValues('offered', 'sale'),
    locationAreaId: 'not-a-canonical-area',
    price: '100',
    mapsLink: 'https://maps.example/private',
  };
  const offeredErrors = validateStudioForm(offered).errors;
  assert.ok(offeredErrors.some(error => error.field === 'locationAreaId' && error.code === 'invalid_area'));
  assert.ok(offeredErrors.some(error => error.field === 'mapsLink' && error.code === 'invalid_location_link'));

  const wanted = {
    ...createStudioFormValues('wanted', 'sale'),
    preferredAreaMode: 'specific_areas' as const,
    preferredAreaIds: ['not-a-canonical-area'],
    budgetMinimum: '100',
    budgetMaximum: '50',
  };
  const wantedErrors = validateStudioForm(wanted).errors;
  assert.ok(wantedErrors.some(error => error.field === 'preferredAreaIds' && error.code === 'invalid_area'));
  assert.ok(wantedErrors.some(error => error.field === 'budgetMinimum' && error.code === 'invalid_budget'));
});

test('STRUCTURAL: Studio builders persist exactly one Studio room without bedroom or duplicate native preferences', () => {
  const property = buildStudioProperty({
    ...createStudioFormValues('offered', 'sale'),
    locationAreaId: 'salmiya',
    price: '100',
    kitchen: 'no',
  }, 'studio-shape', 'offer-shape');
  assert.equal(property.typeDetails?.propertyType, 'apartment');
  assert.equal(property.typeDetails?.propertyType === 'apartment' ? property.typeDetails.apartmentSubtype : undefined, 'studio');
  assert.equal(property.typeDetails?.propertyType === 'apartment' ? property.typeDetails.studioRoomCount : undefined, 1);
  assert.equal(property.typeDetails?.propertyType === 'apartment' && 'bedroomCount' in property.typeDetails, false);

  const requirement = buildStudioRequirement({
    ...createStudioFormValues('wanted', 'rent'),
    preferredAreaMode: 'specific_areas',
    preferredAreaIds: ['salmiya'],
    budgetMinimum: '10',
    budgetMaximum: '20',
    bathrooms: '1',
    areaSquareMeters: '25',
    floorNumber: '3',
    kitchen: 'required',
    hall: 'must_not_have',
  }, '44444444-4444-4444-8444-444444444444', 'seeker-shape');
  const preferences = requirement.catalogPreferences ?? [];
  assert.equal(new Set(preferences.map(preference => preference.field)).size, preferences.length);
  assert.equal(preferences.some(preference => preference.field === 'bathroomCount'), false);
  assert.equal('bedroomsMinimum' in requirement, false);
  assert.equal(requirement.bathroomsMinimum, 1);
  assert.deepEqual(preferences.find(preference => preference.field === 'apartmentSubtype'), {
    field: 'apartmentSubtype',
    kind: 'choice',
    value: 'studio',
  });
  assert.deepEqual(preferences.find(preference => preference.field === 'builtUpAreaSquareMeters'), {
    field: 'builtUpAreaSquareMeters',
    kind: 'number',
    comparison: 'minimum',
    value: 25,
  });
  assert.deepEqual(preferences.find(preference => preference.field === 'floorNumber'), {
    field: 'floorNumber',
    kind: 'number',
    comparison: 'exact',
    value: 3,
  });
});

test('STRUCTURAL: Studio projections exclude building aggregates and reject unsupported legacy fields', () => {
  const property = buildStudioProperty({
    ...createStudioFormValues('offered', 'sale'),
    locationAreaId: 'salmiya',
    price: '100',
    kitchen: 'unknown',
    hall: 'no',
    parking: 'yes',
  }, 'studio-no-building-facts', 'offer-no-building-facts');
  const propertyDetails = property.typeDetails as unknown as Record<string, unknown>;
  for (const field of [
    'bedroomCount',
    'unitCount',
    'apartmentCount',
    'shopCount',
    'officeCount',
    'floorCount',
    'bedroomsPerUnit',
    'bathroomsPerUnit',
  ]) {
    assert.equal(field in propertyDetails, false, `Studio Property must not persist ${field}`);
  }
  assert.equal(propertyDetails.bathroomCount, 1);
  assert.equal(propertyDetails.hasHall, false);
  assert.equal(propertyDetails.hasParking, true);
  assert.equal('hasKitchen' in propertyDetails, false, 'untouched offered kitchen remains unspecified');

  const requirement = buildStudioRequirement({
    ...createStudioFormValues('wanted', 'sale'),
    preferredAreaMode: 'all_kuwait',
    budgetMinimum: '1',
    budgetMaximum: '10',
    kitchen: 'not_important',
  }, '66666666-6666-4666-8666-666666666666', 'seeker-no-building-facts');
  const requirementRecord = requirement as unknown as Record<string, unknown>;
  for (const field of [
    'bedroomsMinimum',
    'unitCount',
    'apartmentCount',
    'shopCount',
    'officeCount',
    'floorCount',
    'bedroomsPerUnit',
    'bathroomsPerUnit',
  ]) {
    assert.equal(field in requirementRecord, false, `Studio Requirement must not persist ${field}`);
  }
  assert.equal(requirement.bathroomsMinimum, 1);
  assert.equal(requirement.catalogPreferences?.some(preference => preference.field === 'hasKitchen'), false);

  const legacyZeroBathRequirement = { ...requirement, bathroomsMinimum: 0 };
  const zeroRequirementValues = readStudioRequirement(legacyZeroBathRequirement);
  assert.equal(zeroRequirementValues.bathrooms, '0');
  assert.equal(getStudioBathroomConfirmationCase(zeroRequirementValues), 'zero');
  const editedZeroRequirement = buildStudioRequirement({
    ...zeroRequirementValues,
    description: 'Keep historical zero until confirmed',
  }, requirement.id, requirement.seekerId);
  assert.equal(editedZeroRequirement.bathroomsMinimum, 0);

  const { bathroomsMinimum: _removedBathrooms, ...missingBathRequirement } = requirement;
  const missingRequirementValues = readStudioRequirement(
    missingBathRequirement as unknown as Parameters<typeof readStudioRequirement>[0],
  );
  assert.equal(missingRequirementValues.bathrooms, '');
  assert.equal(getStudioBathroomConfirmationCase(missingRequirementValues), 'missing');

  const aggregateProperty = {
    ...property,
    typeDetails: { ...property.typeDetails, unitCount: 1 },
  } as unknown as Parameters<typeof isStudioProperty>[0];
  assert.equal(isStudioProperty(aggregateProperty), false, 'legacy Studio records with building aggregates cannot enter the dedicated editor');
  const aggregateRequirement = {
    ...requirement,
    unitCount: 1,
  } as unknown as Parameters<typeof isStudioRequirement>[0];
  assert.equal(isStudioRequirement(aggregateRequirement), false, 'building aggregate requirement fields are unsupported');
  const unknownPreferenceRequirement = {
    ...requirement,
    catalogPreferences: [
      ...(requirement.catalogPreferences ?? []),
      { field: 'unknownLegacyStudioPreference', kind: 'choice', value: 'legacy' },
    ],
  } as unknown as Parameters<typeof isStudioRequirement>[0];
  assert.equal(
    isStudioRequirement(unknownPreferenceRequirement),
    false,
    'unknown legacy catalog preferences cannot be silently discarded',
  );
});

test('Studio sale/rent offered/wanted values survive save, reopen and editing', () => {
 for (const mode of ['offered', 'wanted'] as const) for (const transaction of ['rent', 'sale'] as const) {
  const values = { ...createStudioFormValues(mode, transaction), locationAreaId: mode === 'offered' ? 'salmiya' : '', price: mode === 'offered' ? '450' : '', preferredAreaMode: mode === 'wanted' ? 'all_kuwait' as const : 'specific_areas' as const, budgetMaximum: mode === 'wanted' ? '500' : '', floorNumber: '-1' };
  if (mode === 'offered') {
   const first = buildStudioProperty(values, '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222');
   const reopened = readStudioProperty(JSON.parse(JSON.stringify(first)));
   assert.equal(reopened.floorNumber, '-1'); assert.equal(reopened.transaction, transaction); assert.equal(reopened.price, '450');
   const edited = buildStudioProperty({ ...reopened, price: '475' }, first.core.id, first.activeOffer.id);
   const again = readStudioProperty(edited);
   assert.equal(again.price, '475'); assert.equal(again.floorNumber, '-1'); assert.equal(edited.core.id, first.core.id);
  } else {
   const first = buildStudioRequirement(values, '11111111-1111-4111-8111-111111111111', 'seeker-1');
   const reopened = readStudioRequirement(JSON.parse(JSON.stringify(first)));
   assert.equal(reopened.floorNumber, '-1'); assert.equal(reopened.transaction, transaction); assert.equal(reopened.budgetMaximum, '500');
   const edited = buildStudioRequirement({ ...reopened, budgetMaximum: '525' }, first.id, first.seekerId!);
   assert.equal(readStudioRequirement(edited).budgetMaximum, '525'); assert.equal(readStudioRequirement(edited).floorNumber, '-1'); assert.equal(edited.seekerId, 'seeker-1');
  }
 }
});

test('Studio kitchens and wanted housing retain exact independent values through save and reopen',()=>{
 const kitchens=[{layout:'american' as const,equipment:'equipped' as const},{layout:'regular' as const,equipment:'unequipped' as const}];
 const offered={...createStudioFormValues('offered','rent'),locationAreaId:'salmiya',price:'400',kitchens};
 const property=buildStudioProperty(offered,'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');
 assert.deepEqual(readStudioProperty(property).kitchens,kitchens);
 const wanted={...createStudioFormValues('wanted','rent'),preferredAreaMode:'all_kuwait' as const,budgetMaximum:'500',occupancy:'women' as const,kitchens};
 const requirement=buildStudioRequirement(wanted,'11111111-1111-4111-8111-111111111111','seeker-1');
 assert.deepEqual(readStudioRequirement(requirement).kitchens,kitchens);assert.equal(readStudioRequirement(requirement).occupancy,'women');
});
