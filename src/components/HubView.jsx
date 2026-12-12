// "Início": four blocks (especificacao-menu.md section 7). Each number appears once.
import { useEffect, useMemo, useState } from 'react';
import Icon from './ui/Icon';
import RouteLink from './ui/RouteLink';
import TransactionRow from './TransactionRow';
import { formatMoney } from '../utils/money';
import { attentionItems, categoryBlock } from '../utils/homeSummary.js';
import { buildCashFlowForecast } from '../utils/cashFlowForecast.js';
import { detectSubscriptions } from '../utils/subscriptionDetection.js';
import { getUserSubscriptions } from '../services/subscriptionsService.js';

const money = (v) => `${v < 0 ? '\u2212' : ''}R$ ${formatMoney(Math.abs(v))}`;
const STATE_WORD = { warn: 'perto do limite', over: 'acima do limite' };

export default function HubView({
  balance, totalIncome, totalExpense, monthLabel, filteredTransactions, transactions, creditCards, tasks, invites,
  getCategoryBudgetInfo, hasProject, activeProjectId, currentUserId, canAdd, navigate, onOpen, onAdd, onOpenBell,
}) {
  const [saved, setSaved] = useState(null);

  useEffect(() => {
    let alive = true;
    getUserSubscriptions(currentUserId, activeProjectId)
      .then((list) => { if (alive) setSaved(list); })
      .catch((err) => console.error(err));
    return () => { alive = false; };
  }, [currentUserId, activeProjectId]);

  const subscriptions = useMemo(() => detectSubscriptions(transactions), [transactions]);
  const pending = useMemo(() => {
    if (!saved) return 0;
    const known = new Set(saved.flatMap((s) => [s.detectedId, String(s.merchant || '').toLowerCase()]));
    return subscriptions.filter((d) => !known.has(d.id) && !known.has(String(d.merchant).toLowerCase())).length;
  }, [saved, subscriptions]);

  // Same engine and inputs as Análises > Previsão, so both show the same number.
  const next = useMemo(
    () => buildCashFlowForecast({ transactions, creditCards, subscriptions, monthsAhead: 3 }).months[0],
    [transactions, creditCards, subscriptions]
  );
  const categories = categoryBlock(filteredTransactions, getCategoryBudgetInfo);
  const alerts = attentionItems({
    categories, creditCards, transactions, tasks, invites, pendingSubscriptions: pending, hasProject,
  });
  const latest = useMemo(
    () => [...filteredTransactions].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 5),
    [filteredTransactions]
  );
  const used = totalIncome > 0 ? Math.round((totalExpense / totalIncome) * 100) : null;

  if (transactions.length === 0) {
    return (
      <section className="panel start" aria-labelledby="start-title">
        <h2 id="start-title">Comece por aqui</h2>
        <p className="muted">{canAdd ? 'Com alguns lançamentos o Karonte mostra o saldo e os limites.' : 'Este projeto ainda não tem lançamentos.'}</p>
        {canAdd ? (
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={onAdd}><Icon name="pen" small /> Registrar um lançamento</button>
            <RouteLink to="/importar/extrato" navigate={navigate} className="btn btn-secondary"><Icon name="import" small /> Importar extrato do banco</RouteLink>
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <div className="home-grid">
      <section className="panel" aria-labelledby="home-balance">
        <h2 id="home-balance" className="muted-title">Saldo de {monthLabel}</h2>
        <p className={`big num${balance < 0 ? ' neg' : ''}`}>{money(balance)}</p>
        {totalIncome + totalExpense > 0 ? (
          <div className="split" aria-hidden="true">
            <i className="split-in" style={{ flexGrow: totalIncome || 0 }} />
            <i className="split-out" style={{ flexGrow: totalExpense || 0 }} />
          </div>
        ) : null}
        {used !== null ? <p className="muted">Você gastou {used}% do que entrou</p> : null}
        <dl className="flow">
          <div><dt>Entradas</dt><dd className="num in">+R$ {formatMoney(totalIncome)}</dd></div>
          <div><dt>Saídas</dt><dd className="num out">{'\u2212'}R$ {formatMoney(totalExpense)}</dd></div>
        </dl>
        {next ? (
          <p className="forecast">
            <span>Previsão para {new Date(next.year, next.month - 1, 1).toLocaleDateString('pt-BR', { month: 'long' })}: <b className="num">{money(next.projectedBalance)}</b></span>
            <RouteLink to="/analises/previsao" navigate={navigate} className="btn-link">Ver previsão</RouteLink>
          </p>
        ) : null}
      </section>

      <section className="panel" aria-labelledby="home-alerts">
        <h2 id="home-alerts">Precisa de atenção</h2>
        {alerts.length === 0 ? (
          <p className="ok-line"><Icon name="check" /> Tudo em dia este mês</p>
        ) : (
          <ul className="alerts">
            {alerts.map((a) => {
              const content = <><span className={`alert-ico ${a.kind}`}><Icon name={a.icon} /></span><span>{a.text}</span><Icon name="right" small /></>;
              return (
                <li key={a.id}>
                  {a.to
                    ? <RouteLink to={a.to} navigate={navigate}>{content}</RouteLink>
                    : <button type="button" onClick={onOpenBell}>{content}</button>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="panel" aria-labelledby="home-cats">
        <h2 id="home-cats">Categorias e limites</h2>
        {categories.length === 0 ? <p className="muted">Nenhuma despesa em {monthLabel}.</p> : (
          <ul className="cats">
            {categories.map((c) => (
              <li key={c.name}>
                <div className="cat-top">
                  <b>{c.name}</b>
                  <span className="num">{c.limit > 0 ? `R$ ${formatMoney(c.spent)} de R$ ${formatMoney(c.limit)}, ${c.percent}%` : `R$ ${formatMoney(c.spent)}`}</span>
                </div>
                <div className={`bar ${c.state}`} aria-hidden="true"><i style={{ width: `${Math.min(c.percent, 100)}%` }} /></div>
                {STATE_WORD[c.state] ? <span className={`chip ${c.state}`}><Icon name="alert" small /> {STATE_WORD[c.state]}</span> : null}
              </li>
            ))}
          </ul>
        )}
        <RouteLink to="/planejar/orcamento" navigate={navigate} className="btn-link">Ver orçamento</RouteLink>
      </section>

      <section className="panel" aria-labelledby="home-latest">
        <h2 id="home-latest">Últimos lançamentos</h2>
        {latest.length === 0 ? <p className="muted">Nenhum lançamento em {monthLabel}.</p> : (
          <ul className="tx-list">{latest.map((t) => <TransactionRow key={t.id} tx={t} onOpen={onOpen} />)}</ul>
        )}
        <RouteLink to="/lancamentos" navigate={navigate} className="btn-link">Ver todos</RouteLink>
      </section>
    </div>
  );
}
