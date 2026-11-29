import { IdentityButton } from "./IdentityButton";

export function AccountButton({
  title,
  variant,
  disabled,
  onPress,
  testID,
}: {
  title: string;
  variant?: "outline";
  disabled?: boolean;
  onPress(): void;
  testID?: string;
}) {
  return (
    <IdentityButton
      label={title}
      secondary={variant === "outline"}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
    />
  );
}
