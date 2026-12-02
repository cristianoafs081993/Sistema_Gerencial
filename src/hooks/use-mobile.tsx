import * as React from "react";

const MOBILE_BREAKPOINT = 768;

function readIsMobile() {
  return typeof window !== "undefined" && window.innerWidth < MOBILE_BREAKPOINT;
}

export function useIsMobile() {
  // Inicializa de forma síncrona para que o celular não renderize a tabela antes dos cards.
  const [isMobile, setIsMobile] = React.useState<boolean>(readIsMobile);

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
    const onChange = () => {
      setIsMobile(readIsMobile());
    };
    mql.addEventListener("change", onChange);
    setIsMobile(readIsMobile());
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return isMobile;
}
