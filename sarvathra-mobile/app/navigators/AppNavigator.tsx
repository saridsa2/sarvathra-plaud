import { NavigationContainer } from "@react-navigation/native"
import { createNativeStackNavigator } from "@react-navigation/native-stack"

import { CompanionScreen } from "@/features/companion/CompanionScreen"
import { useAppTheme } from "@/theme/context"

import type { AppStackParamList, NavigationProps } from "./navigationTypes"
import { navigationRef } from "./navigationUtilities"

const Stack = createNativeStackNavigator<AppStackParamList>()
export function AppNavigator(props: NavigationProps) {
  const { navigationTheme } = useAppTheme()
  return (
    <NavigationContainer ref={navigationRef} theme={navigationTheme} {...props}>
      <Stack.Navigator initialRouteName="Companion" screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Companion" component={CompanionScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  )
}
