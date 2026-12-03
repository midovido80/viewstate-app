import type { PropertyDetailField } from "@workspace/property-domain";
import type { RequirementFormValues } from "./personRequirementWorkflow";

/** Legacy exclusions stay in stored records until the user saves this checkbox-based editor. */
export function checkboxRequirementServices(
  values: RequirementFormValues,
  amenityFields: readonly PropertyDetailField[],
): RequirementFormValues {
  const checkboxFields = new Set<string>([
    ...amenityFields,
    "hasCentralAC",
    "hasMaidRoom",
    "hasDriverRoom",
  ]);
  const commercialCheckboxes = new Set([
    "cleaning",
    "security",
    "cameras",
    "elevators",
  ]);
  return {
    ...values,
    centralAC: values.centralAC === true ? true : undefined,
    driverRoom: values.driverRoom === true ? true : undefined,
    swimmingPool: values.swimmingPool === true ? true : undefined,
    gym: values.gym === true ? true : undefined,
    seaView: values.seaView === true ? true : undefined,
    preferredAmenityExclusions: undefined,
    catalogPreferences: values.catalogPreferences?.filter(
      (item) =>
        !(
          item.kind === "feature" &&
          item.value === false &&
          checkboxFields.has(item.field)
        ),
    ),
    commercialServices:
      values.commercialServices === undefined
        ? undefined
        : Object.fromEntries(
            Object.entries(values.commercialServices).filter(
              ([field, value]) =>
                !(commercialCheckboxes.has(field) && value === false),
            ),
          ),
  };
}
