import { createContext, useContext } from "react";
export const DemoContext = createContext({ demo: false, setDemo: (_value: boolean) => {} });
export const useDemo = () => useContext(DemoContext);
