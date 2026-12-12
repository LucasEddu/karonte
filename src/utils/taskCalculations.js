export const computeParcelaValue = (meta, parcelas) =>
  meta > 0 && parcelas > 0 ? meta / parcelas : 0;

export const computeParcelasPagas = (paidAmount, parcelaValue, parcelas) =>
  parcelaValue > 0 ? Math.min(parcelas, Math.floor((paidAmount + 1e-9) / parcelaValue)) : 0;

export const computeParcelasRestantes = (parcelas, parcelasPagas) =>
  parcelas > 0 ? Math.max(0, parcelas - parcelasPagas) : 0;

export const computeTaskProgressPct = (task) => {
  const meta = Number(task.metaValue) || 0;
  const paid = Number(task.paidAmount) || 0;
  const isDespesa = task.type === 'despesa';

  if (meta > 0) {
    if (isDespesa) return Math.min(100, (paid / meta) * 100);
    return task.completed ? 100 : Math.min(100, (paid / meta) * 100);
  }
  return task.completed ? 100 : 0;
};

export const resolveTaskMetaValue = (metaFromInput, parcelas, parcelaFromInput) =>
  metaFromInput > 0
    ? metaFromInput
    : parcelas > 0 && parcelaFromInput > 0
      ? parcelas * parcelaFromInput
      : 0;

export const computeInitialPaidAmount = (parcelas, parcelaFromInput, parcelasPagas) =>
  parcelas > 0 && parcelaFromInput > 0 && parcelasPagas > 0
    ? Math.min(parcelasPagas, parcelas) * parcelaFromInput
    : null;

/**
 * Valor pago a gravar ao EDITAR uma tarefa parcelada.
 * Se o usuario nao mexeu em "parcelas pagas", o valor pago existente e preservado
 * (retorna null = nao gravar paidAmount). So recalcula quando o campo mudou.
 */
export const resolveEditedPaidAmount = ({
  existingPaid = 0,
  existingMeta = 0,
  existingParcelas = 0,
  newParcelas = 0,
  newParcelaValue = 0,
  newParcelasPagas = 0,
}) => {
  const originalParcelaValue = computeParcelaValue(Number(existingMeta) || 0, Number(existingParcelas) || 0);
  const originalPagas = computeParcelasPagas(
    Number(existingPaid) || 0,
    originalParcelaValue,
    Number(existingParcelas) || 0
  );
  if (newParcelasPagas === originalPagas) return null;
  if (newParcelasPagas <= 0) return 0;
  return computeInitialPaidAmount(newParcelas, newParcelaValue, newParcelasPagas);
};
