import RouteLink from './ui/RouteLink';
import StatementImportView from './StatementImportView';
import InvoiceImportView from './InvoiceImportView';
import ImportHistoryView from './ImportHistoryView';

const TABS = [
  { id: 'statement', label: 'Extrato', path: '/importar/extrato' },
  { id: 'invoice', label: 'Nota fiscal', path: '/importar/nota' },
  { id: 'history', label: 'Histórico', path: '/importar/historico' },
];

export default function ImportHubView(props) {
  const { tab, navigate } = props;

  return (
    <div className="import-view main-content">
      <nav className="tabs" aria-label="Seções de Importar">
        {TABS.map((item) => (
          <RouteLink key={item.id} to={item.path} navigate={navigate} aria-current={tab === item.id ? 'page' : undefined}>{item.label}</RouteLink>
        ))}
      </nav>

      {tab === 'statement' ? <StatementImportView {...props} embedded /> : null}
      {tab === 'invoice' ? (
        <InvoiceImportView
          expenseCategories={props.expenseCategories}
          canAddToProject={props.canAddToProject}
          onSaveInvoice={props.onSaveInvoice}
          formatMoney={props.formatMoney}
        />
      ) : null}
      {tab === 'history' ? (
        <ImportHistoryView
          currentUser={props.currentUser}
          activeProjectId={props.activeProjectId}
          activeProject={props.activeProject}
          transactions={props.transactions}
          canDeleteInProject={props.canDeleteInProject}
          onUndoImport={props.onUndoImport}
          formatMoney={props.formatMoney}
        />
      ) : null}
    </div>
  );
}
