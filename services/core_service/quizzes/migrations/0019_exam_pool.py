"""PostgreSQL-only derived index. No change to the authoritative questions."""
from django.db import migrations


def install(apps, schema_editor):
    if schema_editor.connection.vendor != 'postgresql':
        return
    schema_editor.execute("""
        CREATE TABLE quizzes_exam_pool (
            id bigint PRIMARY KEY REFERENCES quizzes_bankquestion(id) ON DELETE CASCADE,
            revision integer NOT NULL,
            subject text NOT NULL, language text NOT NULL, topic text NOT NULL,
            difficulty text NOT NULL, material text NOT NULL,
            checked boolean NOT NULL DEFAULT false
        );
        CREATE INDEX exam_pool_pending ON quizzes_exam_pool (id) WHERE NOT checked;
        CREATE INDEX exam_pool_draw ON quizzes_exam_pool
            (language, subject, topic, difficulty, material, id) WHERE checked;
        CREATE TABLE quizzes_exam_counts (
            language text, subject text, topic text, difficulty text, material text,
            available integer NOT NULL CHECK (available >= 0),
            PRIMARY KEY(language, subject, topic, difficulty, material)
        );

        CREATE FUNCTION km_pool_count() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF TG_OP <> 'INSERT' AND OLD.checked THEN
                UPDATE quizzes_exam_counts SET available = available - 1
                 WHERE (language, subject, topic, difficulty, material) =
                       (OLD.language, OLD.subject, OLD.topic, OLD.difficulty, OLD.material);
            END IF;
            IF TG_OP <> 'DELETE' AND NEW.checked THEN
                INSERT INTO quizzes_exam_counts VALUES
                    (NEW.language, NEW.subject, NEW.topic, NEW.difficulty, NEW.material, 1)
                ON CONFLICT (language, subject, topic, difficulty, material)
                    DO UPDATE SET available = quizzes_exam_counts.available + 1;
            END IF;
            RETURN NULL;
        END $$;
        CREATE TRIGGER km_pool_count AFTER INSERT OR UPDATE OR DELETE ON quizzes_exam_pool
            FOR EACH ROW EXECUTE FUNCTION km_pool_count();

        CREATE FUNCTION km_pool_clear() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            DELETE FROM quizzes_exam_counts;
            RETURN NULL;
        END $$;
        CREATE TRIGGER km_pool_clear AFTER TRUNCATE ON quizzes_exam_pool
            FOR EACH STATEMENT EXECUTE FUNCTION km_pool_clear();

        CREATE FUNCTION km_pool_sync() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF TG_OP = 'UPDATE' THEN
                DELETE FROM quizzes_exam_pool WHERE id = OLD.id;
            END IF;
            IF NEW.exam_status = 'approved' AND NEW.usage IN ('both','exam') THEN
                INSERT INTO quizzes_exam_pool (id, revision, subject, language, topic, difficulty, material)
                    VALUES (NEW.id, NEW.revision, NEW.subject, NEW.language, NEW.exam_topic_code,
                            NEW.difficulty, coalesce(NEW.material_id::text, ''));
            END IF;
            RETURN NULL;
        END $$;
        CREATE TRIGGER km_pool_sync AFTER INSERT OR UPDATE ON quizzes_bankquestion
            FOR EACH ROW EXECUTE FUNCTION km_pool_sync();

        CREATE FUNCTION km_pool_material() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            UPDATE quizzes_exam_pool SET checked = false
                WHERE material = NEW.id::text AND checked;
            RETURN NULL;
        END $$;
        CREATE TRIGGER km_pool_material AFTER UPDATE ON quizzes_bankmaterial
            FOR EACH ROW EXECUTE FUNCTION km_pool_material();

        INSERT INTO quizzes_exam_pool (id, revision, subject, language, topic, difficulty, material)
            SELECT id, revision, subject, language, exam_topic_code, difficulty,
                   coalesce(material_id::text, '')
            FROM quizzes_bankquestion WHERE exam_status = 'approved' AND usage IN ('both','exam');
    """)


def uninstall(apps, schema_editor):
    if schema_editor.connection.vendor == 'postgresql':
        schema_editor.execute("""
            DROP TRIGGER km_pool_material ON quizzes_bankmaterial;
            DROP TRIGGER km_pool_sync ON quizzes_bankquestion;
            DROP TABLE quizzes_exam_pool, quizzes_exam_counts;
            DROP FUNCTION km_pool_clear(), km_pool_material(), km_pool_sync(), km_pool_count();
        """)


class Migration(migrations.Migration):
    dependencies = [('quizzes', '0018_examrecording')]
    operations = [migrations.RunPython(install, uninstall)]
