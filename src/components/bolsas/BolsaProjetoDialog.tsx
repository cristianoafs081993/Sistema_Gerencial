import { BolsaProjetoForm } from '@/components/bolsas/BolsaProjetoForm';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { BolsaProjeto } from '@/lib/bolsas';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (projeto: BolsaProjeto) => void;
};

/** Cadastro de projeto novo. A edição fica na aba "Dados básicos" do projeto. */
export function BolsaProjetoDialog({ open, onOpenChange, onSaved }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Novo projeto de bolsa</DialogTitle>
          <DialogDescription>O orientador entra no SIAGES com a matrícula SUAP e vê só os projetos dele.</DialogDescription>
        </DialogHeader>
        {open ? (
          <BolsaProjetoForm
            onCancel={() => onOpenChange(false)}
            onSaved={(salvo) => {
              onOpenChange(false);
              onSaved(salvo);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
