// Monthly evolution and 50-30-20, moved from the old hub to Análises.
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { formatMoney } from '../utils/money';

export default function AnalysisExtras({ monthlyEvolutionData, ruleStats, chartTheme, chartTooltipStyle }) {
  const rows = [['Necessidades', ruleStats?.needsPct, 50], ['Desejos', ruleStats?.wantsPct, 30], ['Poupança', ruleStats?.savingsPct, 20]];
  return (
    <div className="main-content analysis-extras">
      <section className="panel" aria-labelledby="extra-evolution">
        <h2 id="extra-evolution">Receitas e despesas, 6 meses</h2>
        <div role="img" aria-label="Gráfico de barras de receitas e despesas nos últimos 6 meses" style={{ width: '100%', height: 240 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthlyEvolutionData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
              <XAxis dataKey="name" stroke="var(--chart-axis)" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis stroke="var(--chart-axis)" fontSize={12} width={48} tickLine={false} axisLine={false} tickFormatter={(v) => `${(v / 1000).toFixed(0)} mil`} />
              <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => `R$ ${formatMoney(v)}`} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Receitas" fill={chartTheme.income} maxBarSize={22} />
              <Bar dataKey="Despesas" fill={chartTheme.expense} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
      {ruleStats ? (
        <section className="panel" aria-labelledby="extra-rule">
          <h2 id="extra-rule">Regra 50-30-20 no mês</h2>
          <ul className="cats">
            {rows.map(([label, pct, target]) => (
              <li key={label}>
                <div className="cat-top"><b>{label}</b><span className="num">{Math.round(pct || 0)}% (referência {target}%)</span></div>
                <div className="bar ok" aria-hidden="true"><i style={{ width: `${Math.min(pct || 0, 100)}%` }} /></div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
