-- Apply once to an archive created before inverse names were introduced.
ALTER TABLE "entity-schema"."entity-link" ADD COLUMN inverse_relation text CONSTRAINT valid_inverse_relation CHECK (
        char_length(inverse_relation) BETWEEN 1 AND 128
        AND inverse_relation = btrim(inverse_relation)
        AND inverse_relation !~ '[[:cntrl:]]'
        AND strpos(inverse_relation,chr(8232))=0 AND strpos(inverse_relation,chr(8233))=0);
