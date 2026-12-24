import { TextInput as RNTextInput } from "react-native";
import { useKeyboardState } from "react-native-keyboard-controller";

// Android keeps the field focused after Back dismisses the keyboard.
export function TextInput({ caretHidden, ...props }: React.ComponentProps<typeof RNTextInput>) {
  const visible = useKeyboardState((keyboard) => keyboard.isVisible);
  return <RNTextInput {...props} caretHidden={caretHidden || !visible} />;
}
