import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * O nome/trilha da página no cabeçalho foi retirado (o menu lateral já mostra onde o usuário está).
 * Mantido como no-op para não quebrar as telas que ainda o declaram.
 */
export function HeaderSubtitle(_props: { children: React.ReactNode }) {
    return null;
}

export function HeaderActions({ children }: { children: React.ReactNode }) {
    const [target, setTarget] = useState<HTMLElement | null>(null);

    useEffect(() => {
        setTarget(document.getElementById('header-actions'));
    }, []);

    if (!target) return null;

    return createPortal(children, target);
}
