% Access lists with meta-class queries and event attributes.
classdef Secret
    properties (Access = {?Friend, ?matlab.unittest.TestCase})
        Key
    end
    events (ListenAccess = protected)
        Changed
    end
    methods (Access = ?Friend)
        function k = reveal(obj)
            k = obj.Key;
        end
    end
end
