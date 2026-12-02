-- « Créer un projet » : a client can delete one of their own conversations in progress
-- from the history (⋯ → Supprimer). Committed projects (sample requested, brief sent to
-- an expert, and what follows) can never be deleted this way: the sales team follows them.
-- Briefs, recommendations and messages go with the project (ON DELETE CASCADE).
BEGIN;

CREATE OR REPLACE FUNCTION public.atelier_delete_conversation(project uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL OR public.atelier_role() IS DISTINCT FROM 'client' THEN
        RAISE EXCEPTION 'Client requis' USING ERRCODE = '42501';
    END IF;
    DELETE FROM public.projects
    WHERE id = project
      AND client_id = auth.uid()
      AND status = 'draft'
      AND coalesce(state->>'status', 'draft') IN ('draft', 'proposed');
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Conversation introuvable ou déjà engagée' USING ERRCODE = 'P0002';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.atelier_delete_conversation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.atelier_delete_conversation(uuid) TO authenticated;

COMMIT;
