import { useQuery } from '@tanstack/react-query';
import { transparenciaService } from '@/services/transparencia';
import type { Empenho } from '@/types';
import { isEmpenhoZerado } from '@/utils/empenhoAnulado';

/** Valor original e data da anulação de uma NE zerada; `null` enquanto não houver resposta do Portal. */
export function useEmpenhoAnulado(empenho: Empenho | null, enabled = true) {
  const { data = null } = useQuery({
    queryKey: ['empenho-anulado', empenho?.campusUasg, empenho?.numero],
    queryFn: () => transparenciaService.getEmpenhoAnulado(empenho!.numero, empenho!.campusUasg),
    enabled: enabled && !!empenho?.campusUasg && isEmpenhoZerado(empenho),
    retry: false,
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });
  return data;
}
