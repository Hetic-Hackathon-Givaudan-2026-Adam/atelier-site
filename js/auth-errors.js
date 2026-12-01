/* Messages publics en français : ne jamais afficher l'erreur brute du service. */
window.AtelierAuthErrors = Object.freeze({
  message(error) {
    const messages = {
      invalid_credentials: "Email ou mot de passe incorrect.",
      user_not_found: "Email ou mot de passe incorrect.",
      email_not_confirmed: "Confirmez votre adresse email à l’aide du lien reçu avant de vous connecter.",
      email_address_invalid: "Cette adresse email a été refusée. Utilisez une adresse valide à laquelle vous avez accès.",
      email_address_not_authorized: "Les inscriptions avec cette adresse ne sont pas autorisées pour le moment. Contactez l’équipe Atelier.",
      email_exists: "Impossible de créer un compte avec ces informations. Si vous avez déjà un compte, connectez-vous.",
      user_already_exists: "Impossible de créer un compte avec ces informations. Si vous avez déjà un compte, connectez-vous.",
      unexpected_failure: "Un problème technique empêche l’inscription ou la connexion. Réessayez ou contactez l’équipe Atelier.",
      weak_password: "Le mot de passe ne respecte pas les critères requis. Vérifiez les indications sous le champ.",
      over_request_rate_limit: "Trop de tentatives. Patientez quelques instants avant de réessayer.",
      over_email_send_rate_limit: "Trop d’emails ont été demandés. Patientez avant de réessayer.",
      signup_disabled: "Les inscriptions sont temporairement indisponibles.",
      captcha_failed: "La vérification de sécurité a échoué. Réessayez.",
      request_timeout: "Le service met trop de temps à répondre. Réessayez dans quelques instants.",
    };
    if (messages[error?.code]) return messages[error.code];
    if (error?.status === 429) return messages.over_request_rate_limit;
    if (/^invalid login credentials$/i.test(error?.message || "")) return messages.invalid_credentials;
    if (error?.name === "AuthRetryableFetchError" || /failed to fetch|networkerror|network request failed/i.test(error?.message || "")) {
      return "Impossible de joindre le service. Vérifiez votre connexion internet et réessayez.";
    }
    if (error?.message === "La connexion Supabase doit être configurée.") return "Le service de connexion n’est pas encore configuré. Contactez l’équipe Atelier.";
    if (error?.message === "Impossible de charger votre profil Supabase.") return "Votre profil n’a pas pu être chargé. Réessayez ou contactez l’équipe Atelier.";
    return "Impossible de poursuivre pour le moment. Réessayez dans quelques instants.";
  },
});
