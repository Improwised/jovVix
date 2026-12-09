// Decode legacy URL-encoded quiz titles (e.g. "Maps%20and%20Rivers") without
// throwing URIError on titles that contain a literal "%" (e.g. "100% Math").
export const decodeQuizTitle = (title) => {
  if (!title) return "";
  try {
    return decodeURI(title);
  } catch {
    return String(title);
  }
};
