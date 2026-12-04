classdef Weekday < uint8
    %WEEKDAY Days of the week as an enumeration.
    enumeration
        Monday (1)
        Tuesday (2)
        Wednesday (3)
        Thursday (4)
        Friday (5)
        Saturday (6)
        Sunday (7)
    end

    methods
        function tf = isWeekend(day)
            tf = day >= Weekday.Saturday;
        end
    end
end
