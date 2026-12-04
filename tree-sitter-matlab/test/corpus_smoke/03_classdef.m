classdef (Sealed = false) BankAccount < handle & matlab.mixin.Copyable
    %BANKACCOUNT A simple bank account.

    properties (SetAccess = private, GetAccess = public)
        Balance (1,1) double {mustBeNonnegative} = 0
        Owner string = ""
    end

    properties (Constant)
        Currency = 'EUR'
        MaxBalance = 1e6
    end

    properties (Dependent)
        IsEmpty
    end

    properties (Access = protected, Hidden)
        History cell = {}
    end

    events
        Deposited
        Withdrawn
    end

    methods
        function obj = BankAccount(owner, initial)
            arguments
                owner string
                initial (1,1) double = 0
            end
            obj.Owner = owner;
            obj.Balance = initial;
        end

        function deposit(obj, amount)
            obj.Balance = obj.Balance + amount;
            obj.History{end+1} = amount;
            notify(obj, 'Deposited');
        end

        function withdraw(obj, amount)
            if amount > obj.Balance
                error('BankAccount:insufficient', 'Insufficient funds.');
            end
            obj.Balance = obj.Balance - amount;
            notify(obj, 'Withdrawn');
        end

        function value = get.IsEmpty(obj)
            value = obj.Balance == 0;
        end

        function disp(obj)
            fprintf('%s: %.2f %s\n', obj.Owner, obj.Balance, obj.Currency);
        end
    end

    methods (Static)
        function obj = empty_account(owner)
            obj = BankAccount(owner, 0);
        end
    end

    methods (Access = private)
        function log(obj, msg)
            obj.History{end+1} = msg;
        end
    end

    methods (Abstract)
        result = audit(obj)
    end
end
