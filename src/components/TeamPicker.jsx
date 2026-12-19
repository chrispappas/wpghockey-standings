/**
 * Team picker. With no teams (the division is still loading) it shows a disabled placeholder. With `allLabel`
 * the first option is that label ("All Teams") with the value ''.
 */
export default function TeamPicker({ teams, value, onChange, allLabel }) {
  return (
    <>
      <label htmlFor="team-picker" className="sr-only">
        Choose a team
      </label>
      {teams.length ? (
        <select id="team-picker" value={value} onChange={(e) => onChange(e.target.value)}>
          {allLabel && <option value="">{allLabel}</option>}
          {teams.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      ) : (
        <select id="team-picker" disabled>
          <option>Loading…</option>
        </select>
      )}
    </>
  );
}
