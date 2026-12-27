ALTER TABLE public.user_locations
ADD COLUMN location_precision text
NOT NULL DEFAULT 'precise'
CHECK (location_precision IN ('precise', 'approximate'));

CREATE FUNCTION public.enforce_location_precision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF NEW.location_precision = 'approximate' THEN

        NEW.latitude :=
            ROUND(NEW.latitude::numeric, 2)::double precision;

        NEW.longitude :=
            ROUND(NEW.longitude::numeric, 2)::double precision;

        IF NEW.latitude IS NOT NULL
           AND NEW.longitude IS NOT NULL THEN

            NEW.accuracy :=
                GREATEST(COALESCE(NEW.accuracy, 0), 800);

        END IF;

    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER enforce_location_precision
BEFORE INSERT OR UPDATE
ON public.user_locations
FOR EACH ROW
EXECUTE FUNCTION public.enforce_location_precision();