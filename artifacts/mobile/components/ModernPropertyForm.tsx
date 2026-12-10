import { Text } from "@/components/AppText";
import { showsNextKitchenFields } from '@/services/nextFormPresentation';
import { KitchenCountContext, KitchenSlotContext } from '@/components/PropertyWizard';
import { KitchenFields } from '@/components/KitchenFields';
import { validKitchens, type KitchenSpec } from '@workspace/property-domain';
import { getBuiltPropertySector } from '@/services/propertySectorSelection';
import { hasOfficeRequirementServices } from '@workspace/property-domain';
import { CommercialOfferedServices } from '@/components/CommercialOfferedServices';
import { TextInput } from '@/components/FormField';
import { PropertyProfileFields } from '@/components/PropertyProfileFields';
import { getPropertyFormProfile } from '@/services/propertyProfileForm';
import { PropertyFormCard, propertyFormInputStyle } from '@/components/PropertyFormCard';
import { View, StyleSheet } from 'react-native';
import type { PropertyType, PropertyCaptureCategoryId, PropertyDemoCaptureMetadata, PropertyDetailField } from '@workspace/property-domain';
import type { DemoCategoryDefinition } from '@/services/propertyDemoCatalog';
import { parseDemoNumericInput } from '@/services/propertyDemoCatalog';
import { ModernPropertyFields } from '@/components/ModernPropertyFields';
import type { EnrichmentFieldValues } from '@/components/PropertyEnrichmentFields';
import { isDemoFeatureSuppressed, isMappedTemplateField } from '@/services/propertyFactProjection';
import { ChoiceTile as ChoiceChip, ChoiceGrid } from '@/components/FormChoices';
import { NumericQuickPick } from '@/components/NumericQuickPick';
import { FLOOR_NUMBER_QUICK_PICK_VALUES } from '@/services/numericQuickPick';
import { WarehouseFields } from '@/components/WarehouseFields';
import { NearbyServicesSelector } from '@/components/NearbyServicesSelector';
import { CommercialComplexSaleFields } from '@/components/CommercialComplexSaleFields';
import { isCommercialFloorSale } from '@/services/commercialFloorSale';

export interface ModernPropertyFormProps {
  transaction?: 'sale' | 'rent';
  salePrice?: number;
  recordScopeKey: string;
  propertyType: PropertyType;
  values: EnrichmentFieldValues;
  onChange: (field: PropertyDetailField | 'clarification', value: string) => void;
  category?: DemoCategoryDefinition;
  metadata?: PropertyDemoCaptureMetadata;
  nearby: readonly string[];
  language: 'en' | 'ar';
  colors: { foreground: string; border: string; card?: string; primary?: string; destructive?: string; mutedForeground?: string };
  fonts: { regular: string; semiBold: string };
  onDemoChange?: (changes: Partial<PropertyDemoCaptureMetadata>) => void;
  onNearbyChange?: (nearby: readonly string[]) => void;
  onInvalidQuickPickChange?: (field: PropertyDetailField, scopeKey: string, invalid: boolean) => void;
  requireExactValue?: boolean;
  hideFloorUse?: boolean;
  hideApartmentSubtype?: boolean;
  hidePropertyUse?: boolean;
}

function PropertyFormBody({ transaction, salePrice, recordScopeKey, propertyType, values, onChange, category, metadata, nearby, language, colors, fonts, onDemoChange, onNearbyChange, onInvalidQuickPickChange, requireExactValue = false, hideFloorUse = false, hidePropertyUse = false, hideApartmentSubtype = false }: ModernPropertyFormProps) {
  if (propertyType === 'warehouse') return <WarehouseFields recordScopeKey={recordScopeKey} values={values} onChange={onChange} onInvalidQuickPickChange={onInvalidQuickPickChange} />;
  const hasExtraFields = category && (category.numericFields.some(item => !isMappedTemplateField(item.id)) || category.choices.some(choice => !isMappedTemplateField(choice.id)));
  const nearbySection = onNearbyChange && getBuiltPropertySector(propertyType, values.floorUse ?? values.propertyUse) === 'residential' ? <NearbyServicesSelector values={nearby} onChange={onNearbyChange} language={language} color={colors.foreground} fontFamily={fonts.semiBold} /> : null;
  if (propertyType === 'commercial_complex' && transaction === 'sale') return <View><CommercialComplexSaleFields recordScopeKey={recordScopeKey} values={values} onChange={onChange} salePrice={salePrice} onInvalidQuickPickChange={onInvalidQuickPickChange} />{nearbySection}</View>;
  if (isCommercialFloorSale(propertyType, values.floorUse, transaction)) return <View><CommercialComplexSaleFields profile="floor" recordScopeKey={recordScopeKey} values={values} onChange={onChange} salePrice={salePrice} onInvalidQuickPickChange={onInvalidQuickPickChange} />{nearbySection}</View>;
  const profile = getPropertyFormProfile(propertyType, transaction, values);
  if (profile) return <View><PropertyProfileFields recordScopeKey={recordScopeKey} propertyType={propertyType} transaction={transaction} values={values} onChange={onChange} salePrice={salePrice} onInvalidQuickPickChange={onInvalidQuickPickChange} />{profile.nearby ? nearbySection : null}</View>;
  return (
    <View>
      <ModernPropertyFields
        recordScopeKey={recordScopeKey}
        propertyType={propertyType as PropertyType}
        values={values}
        onChange={(field, value) => onChange(field, value)}
        onInvalidQuickPickChange={onInvalidQuickPickChange}
        requireExactValue={requireExactValue}
        hideFloorUse={hideFloorUse}
        hideApartmentSubtype={hideApartmentSubtype}
        hidePropertyUse={hidePropertyUse}
        amenityRenderExtra={
          category && onDemoChange ? (
            <>
              {category.features.filter(feature => !isDemoFeatureSuppressed(feature.id, propertyType, values as Record<string, unknown>, (values as Record<string, string>).floorUse)).map(feature => <ChoiceChip key={feature.id} optionId={feature.id} label={feature.label[language === 'ar' ? 1 : 0]} selected={metadata?.selectedFeatures?.includes(feature.id) ?? false} onPress={() => onDemoChange({ selectedFeatures: metadata?.selectedFeatures?.includes(feature.id) ? metadata.selectedFeatures.filter(id => id !== feature.id) : [...(metadata?.selectedFeatures ?? []), feature.id] })} />)}
            </>
          ) : null
        }
      />
      {nearbySection}
      {propertyType === 'other_built_property' ? (
        <View>
          <Text style={{ color: colors.foreground, fontFamily: fonts.semiBold }}>{language === 'ar' ? 'توضيح نوع العقار' : 'Property clarification'}</Text>
          <TextInput value={(values as Record<string, string>).clarification ?? ''} onChangeText={value => onChange('clarification', value)} style={[styles.input, propertyFormInputStyle, { color: colors.foreground, borderColor: colors.border }]} testID="property-edit-clarification" />
        </View>
      ) : null}
      {category && onDemoChange && hasExtraFields ? <PropertyFormCard title={language === 'ar' ? 'تفاصيل النوع' : 'Type-specific details'} icon="list">
        {category.numericFields.filter(item => !isMappedTemplateField(item.id)).map(item => {
          const current = metadata?.numericValues?.[item.id];
          if (item.kind === 'decimal') {
            return <View key={item.id}><Text style={{ color: colors.foreground, fontFamily: fonts.semiBold }}>{item.label[language === 'ar' ? 1 : 0]}</Text><TextInput value={current === undefined ? '' : String(current)} onChangeText={(value: string) => {
              const parsed = value.trim() === '' ? undefined : parseDemoNumericInput(value, true);
              const invalid = value.trim() !== '' && parsed === null;
              onInvalidQuickPickChange?.(item.id as PropertyDetailField, recordScopeKey, invalid);
              if (parsed === undefined || parsed !== null) {
                const numericValues = { ...(metadata?.numericValues ?? {}) };
                if (parsed === undefined) delete numericValues[item.id]; else numericValues[item.id] = parsed;
                onDemoChange({ numericValues });
              }
            }} keyboardType="decimal-pad" style={[styles.input, propertyFormInputStyle, { color: colors.foreground, borderColor: colors.border }]} /></View>;
          }
          return <NumericQuickPick key={item.id} scopeKey={`${recordScopeKey}:demo:${item.id}`} label={item.label[language === 'ar' ? 1 : 0]} value={current === undefined ? '' : String(current)} quickPickValues={item.id === 'floorNumber' ? FLOOR_NUMBER_QUICK_PICK_VALUES : undefined} requireExactValue onChangeText={value => {
            const numericValues = { ...(metadata?.numericValues ?? {}) };
            if (value.trim() === '') delete numericValues[item.id]; else numericValues[item.id] = Number(value);
            onDemoChange({ numericValues });
          }} onPendingValidityChange={(_scope, invalid) => onInvalidQuickPickChange?.(item.id as PropertyDetailField, recordScopeKey, invalid)} testID={`demo-${item.id}-quick-pick`} />;
        })}
        {category.choices.filter(choice => !isMappedTemplateField(choice.id)).map(choice => <View key={choice.id}><Text style={{ color: colors.foreground, fontFamily: fonts.semiBold }}>{choice.label[language === 'ar' ? 1 : 0]}</Text><ChoiceGrid style={styles.chips}>{choice.options.map(option => <ChoiceChip key={option.id} label={option.label[language === 'ar' ? 1 : 0]} selected={metadata?.choices?.[choice.id] === option.id} role="radio" onPress={() => onDemoChange({ choices: { ...(metadata?.choices ?? {}), [choice.id]: option.id } })} />)}</ChoiceGrid></View>)}
      </PropertyFormCard> : null}
    </View>
  );
}

const styles = StyleSheet.create({ demo: { gap: 10, marginTop: 12 }, input: { minHeight: 48, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12 }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } });


export function ModernPropertyForm(props: ModernPropertyFormProps) {
  let kitchens: readonly KitchenSpec[] | undefined;
  try {
    const parsed = JSON.parse(props.values.kitchens ?? "null");
    if (validKitchens(parsed)) kitchens = parsed;
  } catch {
    /* Validation retains invalid imported drafts. */
  }
  const commercial =
    getBuiltPropertySector(
      props.propertyType,
      props.values.floorUse ?? props.values.propertyUse,
    ) === "commercial";
  if (
    commercial &&
    kitchens === undefined &&
    props.values.hasKitchen !== undefined &&
    props.values.hasKitchen !== ""
  ) {
    kitchens =
      props.values.hasKitchen === "true"
        ? [
            props.values.kitchenAccess === "private" ||
            props.values.kitchenAccess === "shared"
              ? { access: props.values.kitchenAccess }
              : {},
          ]
        : [];
  }
  const applicable = showsNextKitchenFields(
    props.propertyType,
    props.values.apartmentSubtype,
    props.values.floorUse ?? props.values.propertyUse,
  );
  const controls = (part: "count" | "details") =>
    applicable ? (
      <KitchenFields
        part={part}
        value={kitchens}
        scopeKey={`${props.recordScopeKey}:kitchens`}
        commercial={commercial}
        onInvalidChange={(invalid) =>
          props.onInvalidQuickPickChange?.(
            "kitchens",
            props.recordScopeKey,
            invalid,
          )
        }
        onChange={(value) => {
          props.onChange(
            "kitchens",
            value === undefined ? "" : JSON.stringify(value),
          );
          if (commercial && props.values.hasKitchen !== undefined) {
            props.onChange(
              "hasKitchen",
              value === undefined ? "" : value.length ? "true" : "false",
            );
            props.onChange("kitchenAccess", value?.[0]?.access ?? "");
          }
        }}
      />
    ) : null;
  return (
    <KitchenCountContext.Provider value={controls("count")}>
      <KitchenSlotContext.Provider value={controls("details")}>
        <View>
          <PropertyFormBody {...props} />
          {hasOfficeRequirementServices(
            props.propertyType,
            props.values.floorUse as "commercial" | "residential" | undefined,
          ) && (
            <CommercialOfferedServices
              showKitchenControls={!applicable}
              recordScopeKey={props.recordScopeKey}
              values={props.values}
              onChange={props.onChange}
              onInvalidChange={props.onInvalidQuickPickChange}
            />
          )}
        </View>
      </KitchenSlotContext.Provider>
    </KitchenCountContext.Provider>
  );
}
