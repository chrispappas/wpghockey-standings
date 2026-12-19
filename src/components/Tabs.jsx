const TABS = [
  { id: 'games', label: 'Games' },
  { id: 'standings', label: 'Standings' },
];

/** A segmented control; `tabs` defaults to the team page's Games / Standings. */
export default function Tabs({ value, onChange, tabs = TABS }) {
  return (
    <div className="tabs" role="group" aria-label="View">
      {tabs.map((tab) => (
        <button key={tab.id} type="button" aria-pressed={value === tab.id} onClick={() => onChange(tab.id)}>
          {tab.label}
        </button>
      ))}
    </div>
  );
}
