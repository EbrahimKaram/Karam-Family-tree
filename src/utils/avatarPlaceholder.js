/**
 * Returns a data URI for a default avatar SVG, tinted by gender.
 */
export function avatarPlaceholder(gender) {
  const bg = gender === 'Female' ? '#f8bbd0' : '#bbdefb'
  const fg = gender === 'Female' ? '#e91e63' : '#1976d2'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <circle cx="32" cy="32" r="32" fill="${bg}"/>
    <circle cx="32" cy="24" r="11" fill="${fg}" opacity="0.35"/>
    <ellipse cx="32" cy="52" rx="17" ry="13" fill="${fg}" opacity="0.25"/>
  </svg>`
  return 'data:image/svg+xml;base64,' + btoa(svg)
}
