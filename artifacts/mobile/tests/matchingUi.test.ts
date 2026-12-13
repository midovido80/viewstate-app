import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MATCH_ENGINE_VERSION, evaluateMatch } from '@workspace/property-domain';
import type {
  MatchResult,
  MatchingPropertyCandidate,
  Property,
  SeekerRequirement,
} from '@workspace/property-domain';
import {
  buildTransientRequirement,
  groupMatchAllResultsByPerson,
  runMatchingForAllRequirements,
  validMatchingRequirements,
} from '../services/matchingUi.ts';
import { BrokerInitiatedMatching } from '../services/brokerInitiatedMatching.ts';
import { createPerson } from '../services/people.ts';

const REQUIREMENT_ID = '55555555-5555-4555-8555-555555555555';
const AREA_ID = 'abdullah_al_salem';

function matchingProperty(id: string): Property {
  return {
    core: {
      id,
      propertyType: 'apartment',
      locationArea: { id: AREA_ID },
    },
    activeOffer: {
      id: `${id}-offer`,
      propertyCoreId: id,
      transaction: 'rent',
      rentalPrice: { amount: 650, currencyCode: 'KWD' },
      rentalPeriodId: 'monthly',
    },
    typeDetails: {
      propertyType: 'apartment',
      bedroomCount: 2,
      bathroomCount: 2,
    },
  };
}

test('builds the complete approved transient Rent Requirement without persistence', () => {
  const result = buildTransientRequirement({
    id: REQUIREMENT_ID,
    seekerId: 'seeker-1',
    purpose: 'rent',
    propertyType: 'apartment',
    preferredAreaIds: [AREA_ID],
    minimumBudget: 500,
    maximumBudget: 800,
    notes: 'literal broker note',
    bedroomsMinimum: 2,
    bathroomsMinimum: 1,
    occupancy: 'family',
    swimmingPool: false,
    gym: true,
    seaView: false,
    centralAC: true,
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.value, {
    id: REQUIREMENT_ID,
    seekerId: 'seeker-1',
    purpose: 'rent',
    propertyType: 'apartment',
    preferredAreaIds: [AREA_ID],
    budget: { minimum: 500, maximum: 800, currencyCode: 'KWD' },
    notes: 'literal broker note',
    bedroomsMinimum: 2,
    bathroomsMinimum: 1,
    occupancy: 'family',
    rentalPeriodId: 'monthly',
    swimmingPool: false,
    gym: true,
    seaView: false,
    centralAC: true,
  });
});

test('builds Buy without carrying any Rent-only input into M1', () => {
  const result = buildTransientRequirement({
    id: REQUIREMENT_ID,
    seekerId: 'seeker-1',
    purpose: 'buy',
    propertyType: 'villa',
    preferredAreaIds: [AREA_ID],
    minimumBudget: 100_000,
    maximumBudget: 500_000,
    notes: '',
    bedroomsMinimum: 4,
    occupancy: 'family',
    swimmingPool: true,
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.bedroomsMinimum, 4);
  assert.equal('occupancy' in result.value, false);
  assert.equal('swimmingPool' in result.value, false);
});

test('rejects non-canonical areas and incomplete or reversed budgets', () => {
  const nonCanonical = buildTransientRequirement({
    id: REQUIREMENT_ID,
    seekerId: 'seeker-1',
    purpose: 'rent',
    propertyType: 'apartment',
    preferredAreaIds: ['not-approved'],
    minimumBudget: 500,
    maximumBudget: 800,
    notes: '',
  });
  assert.equal(nonCanonical.ok, false);
  if (!nonCanonical.ok) {
    assert.ok(nonCanonical.issues.some(issue => issue.code === 'invalid_area_id'));
  }

  const reversedBudget = buildTransientRequirement({
    id: REQUIREMENT_ID,
    seekerId: 'seeker-1',
    purpose: 'rent',
    propertyType: 'apartment',
    preferredAreaIds: [AREA_ID],
    minimumBudget: 900,
    maximumBudget: 800,
    notes: '',
  });
  assert.equal(reversedBudget.ok, false);
  if (!reversedBudget.ok) {
    assert.ok(reversedBudget.issues.some(issue => issue.code === 'invalid_budget'));
  }
});

test('passes a quick transient Requirement through M4 without a Match store', async () => {
  const transient = buildTransientRequirement({
    id: REQUIREMENT_ID,
    seekerId: 'manual-seeker',
    purpose: 'rent',
    propertyType: 'apartment',
    preferredAreaIds: [AREA_ID],
    minimumBudget: 500,
    maximumBudget: 800,
    notes: '',
    bedroomsMinimum: 2,
    bathroomsMinimum: 1,
  });
  assert.equal(transient.ok, true);
  if (!transient.ok) return;

  const candidates: MatchingPropertyCandidate[] = [
    {
      property: matchingProperty('qualified-property'),
    },
  ];
  const result = await new BrokerInitiatedMatching(
    {
      getRequirement: async id => id === transient.value.id
        ? transient.value
        : null,
    },
    {
      getCandidates: async () => candidates,
    },
  ).runForRequirement(transient.value.id);

  assert.deepEqual(result.matches.map(match => match.propertyId), [
    'qualified-property',
  ]);
  assert.ok(result.matches.every(match => match.engineVersion === MATCH_ENGINE_VERSION && match.qualifies));
});

test('Match All runs every valid Requirement in deterministic input order', async () => {
  const first = buildTransientRequirement({
    id: REQUIREMENT_ID,
    seekerId: 'person-1',
    purpose: 'rent',
    propertyType: 'apartment',
    preferredAreaIds: [AREA_ID],
    minimumBudget: 500,
    maximumBudget: 800,
    notes: '',
  });
  const second = buildTransientRequirement({
    id: '66666666-6666-4666-8666-666666666666',
    seekerId: 'person-2',
    purpose: 'buy',
    propertyType: 'villa',
    preferredAreaIds: [AREA_ID],
    minimumBudget: 100000,
    maximumBudget: 200000,
    notes: '',
  });
  assert.ok(first.ok && second.ok);
  if (!first.ok || !second.ok) return;
  const called: string[] = [];
  const runs = await runMatchingForAllRequirements(
    [first.value, second.value],
    async requirementId => {
      called.push(requirementId);
      return { engineVersion: MATCH_ENGINE_VERSION, requirementId, evaluatedCandidateCount: 0, matches: [], needsConfirmation: [] };
    },
  );
  assert.deepEqual(called, [first.value.id, second.value.id]);
  assert.deepEqual(runs.map(run => run.requirementId), called);
});

test('Match All retains empty Requirement cards without counting them as suggestions', async () => {
  const first = buildTransientRequirement({
    id: REQUIREMENT_ID,
    seekerId: 'person-1',
    purpose: 'rent',
    propertyType: 'apartment',
    preferredAreaIds: [AREA_ID],
    minimumBudget: 500,
    maximumBudget: 800,
    notes: '',
  });
  const second = buildTransientRequirement({
    id: '66666666-6666-4666-8666-666666666666',
    seekerId: 'person-1',
    purpose: 'buy',
    propertyType: 'villa',
    preferredAreaIds: [AREA_ID],
    minimumBudget: 100000,
    maximumBudget: 200000,
    notes: '',
  });
  const empty = buildTransientRequirement({
    id: '77777777-7777-4777-8777-777777777777',
    seekerId: 'person-2',
    purpose: 'rent',
    propertyType: 'apartment',
    preferredAreaIds: [AREA_ID],
    minimumBudget: 500,
    maximumBudget: 800,
    notes: '',
  });
  assert.ok(first.ok && second.ok && empty.ok);
  if (!first.ok || !second.ok || !empty.ok) return;
  const people = [
    createPerson({
      id: 'person-1',
      name: 'Ahmed',
      displayPhone: '+96550000001',
      classifications: ['seeker'],
      notes: '',
    }),
    createPerson({
      id: 'person-2',
      name: 'No matches',
      displayPhone: '+96550000002',
      classifications: ['seeker'],
      notes: '',
    }),
  ];
  const match = (propertyId: string, score: number): MatchResult => ({
    engineVersion: MATCH_ENGINE_VERSION,
    category: 'direct', differenceCount: 0, unknownCount: 0,
    requirementId: REQUIREMENT_ID,
    propertyId,
    eligible: true,
    score,
    priceAmount: 650,
    qualifies: true,
    includedWeight: 100,
    locationRank: 0,
    ineligibilityReasons: [],
    explanations: [],
  });
  const groups = groupMatchAllResultsByPerson(
    [first.value, second.value, empty.value],
    people,
    [
      { engineVersion: MATCH_ENGINE_VERSION, requirementId: first.value.id, evaluatedCandidateCount: 2, matches: [match('property-a', 92)], needsConfirmation: [] },
      { engineVersion: MATCH_ENGINE_VERSION, requirementId: second.value.id, evaluatedCandidateCount: 1, matches: [{ ...match('property-b', 83), requirementId: second.value.id }], needsConfirmation: [] },
      { engineVersion: MATCH_ENGINE_VERSION, requirementId: empty.value.id, evaluatedCandidateCount: 0, matches: [], needsConfirmation: [] },
    ],
  );
  assert.equal(groups.length, 2);
  assert.equal(groups[0]?.person.id, 'person-1');
  assert.deepEqual(
    groups[0]?.requirementGroups.map(group => group.matches[0]?.propertyId),
    ['property-a', 'property-b'],
  );
  assert.equal(groups[1]?.person.id, 'person-2');
  assert.deepEqual(groups[1]?.requirementGroups.map(group => group.requirement.id), [empty.value.id]);
  assert.equal(groups[1]?.requirementGroups[0]?.evaluatedCandidateCount, 0);
  assert.deepEqual(groups[1]?.requirementGroups[0]?.matches, []);
  assert.deepEqual(groups[1]?.requirementGroups[0]?.needsConfirmation, []);
  const { personPropertyCounts } = await import('../services/matchingGroups.ts');
  assert.deepEqual(personPropertyCounts(groups[1]!), { ready: 0, pending: 0 });
  const { groupsWithMatchingProperties } = await import('../services/matchingGroups.ts');
  const pending = { ...match('pending-property', 80), category: 'needs_confirmation' as const, qualifies: false };
  const mixed = [
    { ...groups[0], requirementGroups: [...groups[0].requirementGroups, { ...groups[1].requirementGroups[0], requirement: { ...empty.value, seekerId: 'person-1' } }] },
    { ...groups[1], requirementGroups: [{ ...groups[1].requirementGroups[0], needsConfirmation: [pending] }] },
  ];
  const before = JSON.stringify(mixed);
  const visible = groupsWithMatchingProperties(mixed);
  assert.equal(visible.length, 1);
  assert.deepEqual(visible[0].requirementGroups.map(item => item.requirement.id), [first.value.id, second.value.id]);
  assert.deepEqual(groupsWithMatchingProperties([groups[1]]), []);
  assert.equal(JSON.stringify(mixed), before);
});

test('Match All filters invalid saved Requirements without changing them', () => {
  const valid = {
    id: REQUIREMENT_ID,
    seekerId: 'person-1',
    purpose: 'rent',
    propertyType: 'apartment',
    preferredAreaIds: [AREA_ID],
    budget: { minimum: 500, maximum: 800, currencyCode: 'KWD' },
    notes: '',
  } as SeekerRequirement;
  const invalid = {
    ...valid,
    id: '66666666-6666-4666-8666-666666666666',
    preferredAreaIds: ['not-canonical'],
  };
  assert.deepEqual(validMatchingRequirements([valid, invalid]), [valid]);
  assert.deepEqual(invalid.preferredAreaIds, ['not-canonical']);
});

test('wires the manual bilingual M5 tab and transient results without automatic matching', async () => {
  const [screen, tabLayout, i18n] = await Promise.all([
    readFile('app/(tabs)/matching.tsx', 'utf8'),
    readFile('app/(tabs)/_layout.tsx', 'utf8'),
    readFile('contexts/I18nContext.tsx', 'utf8'),
  ]);

  assert.match(tabLayout, /name="matching"/);
  assert.match(tabLayout, /RaisedTabBar/);
  assert.match(screen, /testID="matching-mode-saved"/);
  assert.match(screen, /testID="matching-mode-quick"/);
  assert.match(screen, /testID="matching-run"/);
  assert.match(screen, /MatchingResultsGroups/);
  assert.match(await readFile('components/MatchingResultsGroups.tsx', 'utf8'), /MatchingResultCard/);
  assert.match(screen, /QuickMatchingResults/);
  const scopedRunner = await readFile('services/matchingScope.ts', 'utf8');
  assert.match(scopedRunner, /MATCH_ENGINE_VERSION/);
  assert.match(screen, /runSavedMatchingScope/);
  assert.match(scopedRunner, /runMatchingForAllRequirements/);
  assert.match(scopedRunner, /groupMatchAllResultsByPerson/);
  assert.match(screen, /runGenerationRef/);
  assert.match(screen, /store\.getProperty\(propertyId\)/);
  assert.match(
    screen,
    /return \(\) => \{\s*active = false;\s*runGenerationRef\.current \+= 1;/,
  );
  assert.match(screen, /runQuickMatching\(filters, candidates, requirements, people/);
  assert.doesNotMatch(screen, /firstSeeker|transientStore|Crypto\.randomUUID|buildTransientRequirement/);
  assert.match(screen, /flexDirection: isRTL \? 'row-reverse' : 'row'/);
  assert.match(i18n, /'matching\.title': 'Matching'/);
  assert.match(i18n, /'matching\.title': 'المطابقة'/);
  assert.match(i18n, /'matching\.results\.unknown': 'Unknown'/);
  assert.match(i18n, /'matching\.results\.unknown': 'غير معروف'/);
  assert.match(i18n, /'matching\.runAll': 'Match all'/);
  assert.match(i18n, /'matching\.runAll': 'مطابقة الكل'/);
  assert.match(screen, /router\.push\(`\/person\/\$\{encodeURIComponent\(personId\)\}`\)/);
  assert.match(screen, /router\.push\(\{ pathname: '\/property\/\[propertyCoreId\]', params: \{ propertyCoreId: propertyId, matchingReturn: token/);

  const explicitHandler = screen.indexOf('const runMatching = async (');
  const firstExecution = screen.indexOf('await runSavedMatchingScope(');
  assert.ok(explicitHandler >= 0 && firstExecution > explicitHandler);
  assert.doesNotMatch(
    screen,
    /saveRequirement|updateRequirement|saveProperty|setItem|setInterval|setTimeout|subscribe/,
  );
  assert.doesNotMatch(screen, /\.sort\(/);
});

test('Saved-record entry delegates execution to the guarded scope runner', async () => {
  const screen = await readFile('app/(tabs)/matching.tsx', 'utf8');
  assert.match(screen, /resolveMatchingScope/);
  assert.match(screen, /runSavedMatchingScope/);
  assert.match(screen, /scope.kind === 'all' && <View style=\{\[styles.modeSwitch/);
  assert.match(screen, /currentScopeRef.current === runScopeKey/);
});

test('Person Details keeps post-save feedback transient and uses classification actions', async () => {
  const personScreen = await readFile('app/person/[personId].tsx', 'utf8');
  assert.match(personScreen, /testID="person-action-confirmation"/);
  assert.match(personScreen, /testID="person-primary-action"/);
  assert.match(personScreen, /getPersonWantedRequirementRoute\(person\.id\)/);
  assert.doesNotMatch(personScreen, /person-saved-next-step|person-saved-add-property|person-add-wanted-studio/);
  assert.doesNotMatch(personScreen, /person-add-requirement/);
});

test('result grouping rejects stale engine versions and filters cross-request results', () => {
  const requirement = buildTransientRequirement({ id: REQUIREMENT_ID, seekerId: 'person-1', purpose: 'rent', propertyType: 'apartment', preferredAreaIds: [AREA_ID], minimumBudget: 500, maximumBudget: 800, notes: '' });
  assert.ok(requirement.ok); if (!requirement.ok) return;
  const people = [createPerson({ id: 'person-1', name: 'A', displayPhone: '+96550000001', classifications: ['seeker'], notes: '' })];
  const match = evaluateMatch(requirement.value, { property: matchingProperty('p') });
  const stale = groupMatchAllResultsByPerson([requirement.value], people, [{ engineVersion: 'old', requirementId: REQUIREMENT_ID, matches: [match], needsConfirmation: [] } as never]);
  assert.deepEqual(stale, []);
  const mixed = groupMatchAllResultsByPerson([requirement.value], people, [{ engineVersion: MATCH_ENGINE_VERSION, requirementId: REQUIREMENT_ID, evaluatedCandidateCount: 2, matches: [match, { ...match, propertyId: 'other', requirementId: 'other' }], needsConfirmation: [] }]);
  assert.deepEqual(mixed[0].requirementGroups[0].matches.map(item => item.propertyId), ['p']);
});

test('cards and refinements handle repeated taps in both languages without changing records', async () => {
  const { registerHooks } = await import('node:module');
  const state = { ar: false, open: true };
  (globalThis as any).__matchingInteraction = state;
  (globalThis as any).React = { createElement: (type: unknown, props: any, ...children: unknown[]) => ({ type, props: { ...props, children: children.length > 1 ? children : children[0] ?? props?.children } }) };
  const stubs = new Map<string, string>([
    ['react', `export default globalThis.React; export const useState = () => [globalThis.__matchingInteraction.open, value => { globalThis.__matchingInteraction.open = value; }];`],
    ['react-native', `export const Text = 'Text'; export const View = 'View'; export const TouchableOpacity = 'TouchableOpacity';`],
    ['@expo/vector-icons', `export const Feather = 'Feather';`],
    ['react-native-svg', `export default 'Svg'; export const Circle = 'Circle';`],
    ['@/components/PropertyCover', `export const PropertyCover = 'PropertyCover';`],
    ['@/components/Button', `export const Button = 'Button';`],
    ['@/components/PropertyFormCard', `export const PropertyFormCard = 'PropertyFormCard';`],
    ['@/components/ChoiceTile', `export const ChoiceGrid = 'ChoiceGrid'; export const ChoiceTile = 'ChoiceTile';`],
    ['@/contexts/I18nContext', `export const useI18n = () => ({ language: globalThis.__matchingInteraction.ar ? 'ar' : 'en', isRTL: globalThis.__matchingInteraction.ar, fonts: { regular: 'r', medium: 'm', semiBold: 's', bold: 'b' }, t: key => key });`],
    ['@/hooks/useColors', `export const useColors = () => ({ foreground: '#111', mutedForeground: '#555' });`],
  ]);
  const hooks = registerHooks({
    resolve(specifier, context, next) { return stubs.has(specifier) ? { url: 'matching-interaction:' + encodeURIComponent(specifier), shortCircuit: true } : next(specifier, context); },
    load(url, context, next) { return url.startsWith('matching-interaction:') ? { format: 'module', source: stubs.get(decodeURIComponent(url.slice('matching-interaction:'.length)))!, shortCircuit: true } : next(url, context); },
  });
  const elements = (value: any): any[] => Array.isArray(value) ? value.flatMap(elements) : value?.props ? [value, ...elements(value.props.children)] : [];
  try {
    const { MatchingResultCard, MatchingStatusBadge } = await import('../components/MatchingResultCard.tsx');
    const { MatchingResultsGroups } = await import('../components/MatchingResultsGroups.tsx');
    const { MatchingRefinements } = await import('../components/MatchingRefinements.tsx');
    const r = buildTransientRequirement({ id: REQUIREMENT_ID, seekerId: 's', purpose: 'rent', propertyType: 'apartment', preferredAreaIds: [AREA_ID], minimumBudget: 500, maximumBudget: 800, notes: '' });
    assert.ok(r.ok); if (!r.ok) return;
    const p = matchingProperty('p'); const result = evaluateMatch(r.value, { property: p });
    const before = JSON.stringify([r.value, p]);
    for (const ar of [false, true]) {
      state.ar = ar; let opens = 0; let replacements = 0;
      for (const [status, icon, color] of [['matched', 'check', '#16A34A'], ['not_met', 'x', '#DC2626'], ['ineligible', 'x', '#DC2626'], ['unknown', 'help-circle', '#B45309']] as const) {
        const badge = elements(MatchingStatusBadge({ status, label: status }));
        assert.equal(badge.find(item => item.type === 'Feather')!.props.name, icon);
        assert.equal(badge.find(item => item.type === 'Feather')!.props.color, '#FFFFFF');
        assert.equal(badge.find(item => item.props.testID === `matching-status-circle-${status}`)!.props.style.backgroundColor, color);
      }
      const group: import('../services/matchingUi.ts').MatchAllPersonGroup = { person: createPerson({ id: 's', name: 'ميدو', displayPhone: '50000000', classifications: ['seeker'] }), requirementGroups: [{ requirement: r.value, evaluatedCandidateCount: 1, matches: [result], needsConfirmation: [] }] };
      let layout: import('../services/matchingGroups.ts').MatchingResultsLayout = { view: 'people' };
      let propertyOpens = 0;
      const renderGroups = (): any[] => elements(MatchingResultsGroups({ groups: [group], properties: [p], layout, onLayoutChange: next => { layout = next; }, policies: {}, busy: false, onRefine: () => {}, onReplace: () => {}, onOpenProperty: () => propertyOpens++ }));
      const switchView = () => renderGroups().find(item => item.props.testID === 'matching-view-properties')!.props.onPress();
      switchView(); assert.equal(layout.view, 'properties');
      assert.equal(renderGroups().find(item => item.props.testID === 'matching-property-toggle-p')!.props.accessibilityState.expanded, true);
      renderGroups().find(item => item.props.testID === 'matching-property-toggle-p')!.props.onPress();
      assert.equal(renderGroups().find(item => item.props.testID === 'matching-property-toggle-p')!.props.accessibilityState.expanded, false);
      renderGroups().find(item => item.props.testID === 'matching-property-toggle-p')!.props.onPress();
      assert.equal(renderGroups().find(item => item.props.testID === 'matching-property-toggle-p')!.props.accessibilityState.expanded, true);
      const pairCard = renderGroups().find(item => item.type === MatchingResultCard)!;
      assert.equal(pairCard.props.expanded, false, 'comparison is opt-in, even for the first result');
      pairCard.props.onToggle();
      assert.equal(renderGroups().find(item => item.type === MatchingResultCard)!.props.expanded, true);
      renderGroups().find(item => item.type === MatchingResultCard)!.props.onToggle();
      assert.equal(renderGroups().find(item => item.type === MatchingResultCard)!.props.expanded, false);
      pairCard.props.onPress(); assert.equal(propertyOpens, 1);
      const card = elements(MatchingResultCard({ ...pairCard.props, expanded: true }));
      assert.equal(card.find(item => item.props.testID === 'matching-property-client-pair') !== undefined, true);
      const { MatchScoreRing } = await import('../components/MatchScoreRing.tsx');
      assert.equal(card.find(item => item.type === MatchScoreRing)?.props.score, result.score, 'the visual score comes unchanged from the engine');
      const ring = elements(MatchScoreRing({ score: result.score }));
      assert.match(ring.find(item => item.props.testID === 'matching-score-ring').props.accessibilityLabel, new RegExp(`${Math.round(result.score)}%`));
      const rows = card.filter(item => String(item.props.testID ?? '').startsWith('matching-compare-'));
      assert.equal(rows[0].props.style.backgroundColor, '#FFFFFF');
      assert.equal(rows[1].props.style.backgroundColor, '#EFF6FF');
      assert.equal(rows[0].props.style.flexDirection, ar ? 'row-reverse' : 'row');
      assert.equal(elements(MatchingResultCard({ ...pairCard.props, expanded: false })).some(item => item.props.testID === 'matching-comparison-table'), false);

      const buttons: any[] = elements(MatchingResultCard({ result, rank: 1, property: p, requirement: r.value, onPress: () => opens++, onReplace: () => replacements++ })).filter(item => item.type === 'Button');
      assert.equal(buttons.length, 2);
      buttons[0].props.onPress(); buttons[0].props.onPress(); buttons[1].props.onPress(); buttons[1].props.onPress();
      assert.equal(opens, 2); assert.equal(replacements, 2);
      assert.equal(buttons[0].props.title, ar ? 'عرض العقار' : 'View property');
      assert.equal(buttons[1].props.title, ar ? 'اقتراح عقار آخر' : 'Suggest another property');
      let shares = 0, followups = 0;
      const nextActions = elements(MatchingResultCard({ result, rank: 1, property: p, requirement: r.value, onPress: () => opens++, onShare: () => shares++, onFollowup: () => followups++ }));
      nextActions.find(item => item.props.testID === `matching-share-${r.value.id}-${result.propertyId}`)!.props.onPress();
      nextActions.find(item => item.props.testID === `matching-followup-${r.value.id}-${result.propertyId}`)!.props.onPress();
      assert.equal(shares, 1); assert.equal(followups, 1); assert.equal(JSON.stringify([r.value, p]), before);
      // The collapsed overview must expose a real difference or missing information,
      // without accidentally turning unknown evidence into a green success.
      const stricter = { ...r.value, bedroomsMinimum: 3 };
      const differing = evaluateMatch(stricter, { property: p });
      const compact = elements(MatchingResultCard({ result: differing, rank: 1, property: p, requirement: stricter, onPress: () => {}, expanded: false }));
      assert.equal(compact.some(item => item.props.testID === 'matching-comparison-table'), false);
      const compactSummary = compact.find(item => item.props.testID === 'matching-card-summary')!;
      assert.equal(elements(compactSummary).find(item => item.type === MatchingStatusBadge)!.props.status, 'not_met');
      assert.ok(JSON.stringify(compactSummary).includes(ar ? 'المطلوب' : 'Requested'));
      const incompleteRequest = { ...r.value, centralAC: true };
      const unknown = evaluateMatch(incompleteRequest, { property: p });
      const incomplete = elements(MatchingResultCard({ result: unknown, rank: 1, property: p, requirement: incompleteRequest, onPress: () => {}, expanded: false }));
      assert.equal(elements(incomplete.find(item => item.props.testID === 'matching-card-summary')).find(item => item.type === MatchingStatusBadge)!.props.status, 'unknown');
      const attention = elements(MatchingResultCard({ result: differing, rank: 1, property: p, requirement: stricter, onPress: () => {}, expanded: true }));
      assert.ok(attention.findIndex(item => item.props.testID === 'matching-attention') < attention.findIndex(item => item.props.testID === 'matching-comparison-table'));
      const noisyRequest = { ...r.value, centralAC: true, swimmingPool: true, gym: true, seaView: true };
      const noisyResult = evaluateMatch(noisyRequest, {property:p});
      const focusedReview = elements(MatchingResultCard({result:noisyResult,rank:1,property:p,requirement:noisyRequest,onPress:()=>{},expanded:true}));
      for(const hidden of ['hasPool','hasSharedGym','hasSeaView'])assert.equal(focusedReview.some(item=>item.props.testID===`matching-compare-${hidden}`),false);
      assert.ok(focusedReview.some(item=>item.props.testID==='matching-compare-hasCentralAC'));
      const hiddenRequest = {...r.value,purpose:'rent',swimmingPool:true} as SeekerRequirement;
      const hiddenBlocking = evaluateMatch(hiddenRequest,{property:p},{strictFields:['hasPool']});
      const blockedSummary=elements(MatchingResultCard({result:hiddenBlocking,rank:1,property:p,requirement:hiddenRequest,onPress:()=>{},expanded:false}));
      assert.equal(elements(blockedSummary.find(item=>item.props.testID==='matching-card-summary')).find(item=>item.type===MatchingStatusBadge)!.props.status,'unknown');
      const minimalBadge = elements(MatchingStatusBadge({ status: 'matched', label: 'Meets', compact: true }));
      assert.equal(minimalBadge.some(item => item.type === 'Text'), false);
      assert.equal(minimalBadge[0].props.accessibilityLabel, 'Meets');
      let policy: import('@workspace/property-domain').MatchingPolicy = {};
      const render = () => elements(MatchingRefinements({ requirement: r.value, policy, busy: false, onChange: next => { policy = next; } }));
      render().find(item => item.props.optionId === 'budget')!.props.onPress(); assert.deepEqual(policy.strictFields, ['budget']);
      render().find(item => item.props.optionId === 'budget')!.props.onPress(); assert.deepEqual(policy.strictFields, []);
      render().find(item => item.props.optionId === 'location')!.props.onPress(); assert.deepEqual(policy.strictFields, ['location']);
      const refinementCopy = JSON.stringify(render());
      assert.ok(refinementCopy.includes(ar ? 'بدائل هذه الجولة: سعر +10٪' : 'This run: price +10%'));
      render().find(item => item.props.optionId === 'location')!.props.onPress(); assert.deepEqual(policy.strictFields, []);

      const emptyGroup: import('../services/matchingUi.ts').MatchAllPersonGroup = {
        person: group.person,
        requirementGroups: [{
          requirement: r.value,
          evaluatedCandidateCount: 2,
          matches: [],
          needsConfirmation: [],
        }],
      };
      const emptyTree = elements(MatchingResultsGroups({
        groups: [emptyGroup],
        properties: [],
        layout: { view: 'people' },
        onLayoutChange: () => {},
        policies: {},
        busy: false,
        onRefine: () => {},
        onReplace: () => {},
        onOpenProperty: () => {},
      }));
      assert.equal(emptyTree.some(item => item.props.testID === `matching-request-group-${r.value.id}`), false);
      assert.equal(emptyTree.some(item => item.props.testID === `matching-person-group-${group.person.id}`), false);
      assert.equal(emptyTree.some(item => item.type === MatchingRefinements), false);
      const zeroCounts = JSON.stringify(emptyTree.find(item => item.props.testID === 'matching-distinct-counts'));
      assert.ok(zeroCounts.includes(ar ? '0 عقارات مرشحة' : '0 suggested properties'));
      assert.equal(emptyTree.some(item => item.type === MatchingResultCard), false);
    }
    assert.equal(JSON.stringify([r.value, p]), before);
  } finally { hooks.deregister(); }
});

test('Return session is bounded, cloned, scoped and never stores matching scores', async () => {
  const { rememberMatchingReturn, readMatchingReturn, matchingBackRoute, withMatchingReturn } = await import('../services/matchingReturnSession.ts');
  const input = { mode: 'saved' as const, scopeRequirementId: REQUIREMENT_ID, policies: { [REQUIREMENT_ID]: { strictFields: ['budget'] } }, excluded: { [REQUIREMENT_ID]: ['p'] }, scrollOffset: 700, layout: { view: 'properties' as const, group: 'property:p', card: null } };
  const now = Date.now(); const token = rememberMatchingReturn(input, now);
  input.excluded[REQUIREMENT_ID].push('later');
  const read = readMatchingReturn(token, now)!;
  assert.deepEqual(read.excluded[REQUIREMENT_ID], ['p']);
  read.excluded[REQUIREMENT_ID].push('mutation');
  assert.deepEqual(readMatchingReturn(token, now)!.excluded[REQUIREMENT_ID], ['p']);
  assert.equal((read as any).matches, undefined);
  assert.deepEqual(read.layout, { view: 'properties', group: 'property:p', card: null });
  assert.match(matchingBackRoute(token), /\/matching\?returnSession=.*&requirementId=/);
  assert.match(withMatchingReturn('/property/p?edit=1', token), /edit=1&matchingReturn=/);
  assert.equal(readMatchingReturn(token, now + 900001), undefined);
  assert.equal(readMatchingReturn('forged', now), undefined);
  assert.equal(matchingBackRoute('forged'), '/properties');
  rememberMatchingReturn({ ...input, scopeRequirementId: undefined }, now);
  assert.equal(readMatchingReturn(token, now), undefined);
});

test('Comparison shows actual client range, area names and unknown evidence in both languages', async () => {
  const { matchingComparisonRows } = await import('../services/matchingPresentation.ts');
  const r = buildTransientRequirement({ id: REQUIREMENT_ID, seekerId: 's', purpose: 'rent', propertyType: 'apartment', preferredAreaIds: ['salmiya'], minimumBudget: 500, maximumBudget: 800, notes: '' });
  assert.ok(r.ok); if (!r.ok) return;
  const base = matchingProperty('p');
  const p = { ...base, core: { ...base.core, locationArea: { id: 'salmiya' } }, activeOffer: { id: 'offer', propertyCoreId: 'p', transaction: 'rent' as const, rentalPrice: { amount: 150, currencyCode: 'KWD' as const }, rentalPeriodId: 'monthly' as const } };
  const result = evaluateMatch(r.value, { property: p });
  for (const language of ['en', 'ar'] as const) {
    const rows = matchingComparisonRows(result, r.value, p, language);
    assert.equal(rows.find(row => row.field === 'budget')!.requested, language === 'ar' ? 'من 500 إلى 800 د.ك' : '500–800 KWD');
    assert.equal(rows.find(row => row.field === 'budget')!.offered, '150 KWD');
    assert.equal(rows.find(row => row.field === 'budget')!.statusLabel, language === 'ar' ? 'أقل من النطاق' : 'Below range');
    assert.equal(rows.find(row => row.field === 'location')!.offered, language === 'ar' ? 'السالمية' : 'Salmiya');
  }
});

test('Comparison marks company staff and bachelors compatible while showing both recorded choices', async () => {
  const { matchingComparisonRows } = await import('../services/matchingPresentation.ts');
  for (const [requested, offered] of [['company_staff', 'bachelor'], ['bachelor', 'company_staff']] as const) {
    const built = buildTransientRequirement({ id: REQUIREMENT_ID, seekerId: 's', purpose: 'rent', propertyType: 'apartment', preferredAreaIds: [AREA_ID], minimumBudget: 500, maximumBudget: 800, notes: '', occupancy: requested });
    assert.ok(built.ok); if (!built.ok) return;
    const base = matchingProperty('p');
    const p = { ...base, typeDetails: { ...base.typeDetails, occupancy: offered } } as Property;
    const result = evaluateMatch(built.value, { property: p });
    for (const language of ['ar', 'en'] as const) {
      const row: import('../services/matchingPresentation.ts').MatchingComparisonRow = matchingComparisonRows(result, built.value, p, language).find(item => item.field === 'occupancy')!;
      assert.equal(row.status, 'matched');
      assert.equal(row.statusLabel, language === 'ar' ? 'متوافق' : 'Meets');
      assert.notEqual(row.requested, row.offered);
      assert.notEqual(row.offered, language === 'ar' ? 'غير مسجل' : 'Not recorded');
    }
  }
});

test('Reverse grouping counts distinct people and properties, preserving separate requests and pending results', async () => {
  const { groupMatchingByProperty, personPropertyCounts, propertyPeopleCounts, matchingCountLabel } = await import('../services/matchingGroups.ts');
  const person = createPerson({ id: 's1', name: 'Same name', displayPhone: '50000001', classifications: ['seeker'] });
  const person2 = createPerson({ id: 's2', name: 'Same name', displayPhone: '50000002', classifications: ['seeker'] });
  const requirement = (id: string, seekerId: string) => {
    const value = buildTransientRequirement({ id, seekerId, purpose: 'rent', propertyType: 'apartment', preferredAreaIds: [AREA_ID], minimumBudget: 500, maximumBudget: 800, notes: '', centralAC: true });
    assert.ok(value.ok); if (!value.ok) throw Error('fixture'); return value.value;
  };
  const r1 = requirement(REQUIREMENT_ID, person.id);
  const r2 = requirement('66666666-6666-4666-8666-666666666666', person.id);
  const r3 = requirement('77777777-7777-4777-8777-777777777777', person2.id);
  const p1 = { ...matchingProperty('p1'), typeDetails: { propertyType: 'apartment' as const, hasCentralAC: true } };
  const p2 = { ...matchingProperty('p2'), typeDetails: p1.typeDetails };
  const evaluate = (r: SeekerRequirement, p: Property) => evaluateMatch(r, { property: p });
  const m1 = evaluate(r1, p1); const m2 = evaluate(r1, p2); const pending = evaluate(r1, matchingProperty('pending'));
  const groups = [
    { person, requirementGroups: [{ requirement: r1, evaluatedCandidateCount: 3, matches: [m1, m2, m1], needsConfirmation: [pending] }, { requirement: r2, evaluatedCandidateCount: 1, matches: [evaluate(r2, p1)], needsConfirmation: [] }] },
    { person: person2, requirementGroups: [{ requirement: r3, evaluatedCandidateCount: 1, matches: [evaluate(r3, p1)], needsConfirmation: [] }] },
  ];
  const before = JSON.stringify(groups);
  const byProperty = groupMatchingByProperty(groups);
  assert.equal(byProperty.length, 3);
  const first = byProperty.find(item => item.propertyId === 'p1')!;
  assert.equal(first.people.length, 2, 'same name does not merge distinct people');
  assert.equal(first.people.find(item => item.person.id === person.id)!.ready.length, 2, 'two requests remain separate, duplicate pair removed');
  assert.deepEqual(propertyPeopleCounts(first), { ready: 2, pending: 0 });
  assert.deepEqual(personPropertyCounts(groups[0]), { ready: 2, pending: 1 });
  assert.deepEqual(propertyPeopleCounts(byProperty.find(item => item.propertyId === 'pending')!), { ready: 0, pending: 1 });
  assert.equal(JSON.stringify(groups), before);
  assert.equal(matchingCountLabel(3, 'properties', true, 'ar'), '3 عقارات تحتاج تأكيد معلومات');
  assert.equal(matchingCountLabel(4, 'people', false, 'ar'), '4 أشخاص لديهم طلبات مناسبة لهذا العقار');
  assert.equal(matchingCountLabel(3, 'properties', false, 'en'), '3 properties suggested');
  const invalidGroups = [{ person, requirementGroups: [{ requirement: r1, evaluatedCandidateCount: 2, matches: [{ ...m1, engineVersion: 'old' }, { ...m1, requirementId: 'wrong' }, { ...m1, eligible: false }, { ...pending, qualifies: false }], needsConfirmation: [{ ...m1 }] }] }];
  assert.deepEqual(groupMatchingByProperty(invalidGroups as never), []);
});

test('Apartment subtype comparison localizes both requested and actual values', async () => {
  const { formatPropertyDetailValue } = await import('../services/propertyDetailPresentation.ts');
  for (const [value, en, ar] of [['standard_apartment', 'Apartment', 'شقة'], ['studio', 'Studio', 'استوديو'], ['duplex', 'Duplex', 'دوبلكس']]) {
    assert.equal(formatPropertyDetailValue('apartmentSubtype', value, 'en'), en);
    assert.equal(formatPropertyDetailValue('apartmentSubtype', value, 'ar'), ar);
  }
  const r = buildTransientRequirement({ id: REQUIREMENT_ID, seekerId: 's', purpose: 'rent', propertyType: 'apartment', preferredAreaIds: [AREA_ID], minimumBudget: 500, maximumBudget: 800, notes: '' });
  assert.ok(r.ok); if (!r.ok) return;
  const req = { ...r.value, catalogPreferences: [{ field: 'apartmentSubtype', kind: 'choice', value: 'standard_apartment' }] } as SeekerRequirement;
  const property = { ...matchingProperty('p'), typeDetails: { propertyType: 'apartment', apartmentSubtype: 'standard_apartment' } } as Property;
  const { matchingComparisonRows } = await import('../services/matchingPresentation.ts');
  for (const language of ['en', 'ar'] as const) {
    const row = matchingComparisonRows(evaluateMatch(req, { property }), req, property, language).find(row => row.field === 'apartmentSubtype')!;
    assert.equal(row.requested, language === 'ar' ? 'شقة' : 'Apartment');
    assert.equal(row.offered, row.requested);
  }
});

test('View request carries matching return token and Back validates it before owner fallback', async () => {
  const screen = await readFile('app/(tabs)/matching.tsx', 'utf8');
  const details = await readFile('app/requirement/view/[requirementId].tsx', 'utf8');
  assert.ok(screen.includes('params: { requirementId, matchingReturn: token }'));
  assert.ok(details.includes('const back = () => router.canGoBack() ? router.back() : readMatchingReturn(matchingReturnToken)'));
  assert.ok(details.includes('router.replace(matchingBackRoute(matchingReturnToken) as never)'));
  assert.ok(details.includes(': record?.seekerId'));
});
