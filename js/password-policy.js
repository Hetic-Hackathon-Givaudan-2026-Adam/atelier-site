/* Critères d'inscription : ne pas appliquer aux connexions existantes. */
window.AtelierPasswordPolicy = Object.freeze({
  missing(value) {
    const password = String(value ?? "");
    const missing = [];
    if (Array.from(password).length < 8) missing.push("8 caractères minimum");
    if (!/[A-Z]/.test(password)) missing.push("une majuscule (A–Z)");
    if (!/[a-z]/.test(password)) missing.push("une minuscule (a–z)");
    if (!/[0-9]/.test(password)) missing.push("un chiffre");
    const symbols = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";
    if (!Array.from(password).some(character => symbols.includes(character))) missing.push("un caractère spécial (ex. : !, ?, @)");
    return missing;
  },
});
