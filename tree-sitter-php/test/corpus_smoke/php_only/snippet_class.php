/**
 * Tagless class definitions with PHP 8.4 syntax.
 */
enum Role: string
{
    case Admin = 'admin';
    case Editor = 'editor';

    public function canPublish(): bool
    {
        return $this === self::Admin;
    }
}

final class Member
{
    public private(set) array $roles = [];

    public string $displayName {
        get => ucfirst($this->name);
        set(string $value) {
            $this->name = trim($value);
        }
    }

    public function __construct(
        private string $name,
        public readonly Role $role = Role::Editor,
    ) {}

    #[\Deprecated(message: 'use grant()')]
    public function addRole(Role $role): void
    {
        $this->grant($role);
    }

    public function grant(Role ...$roles): static
    {
        foreach ($roles as $r) {
            $this->roles[$r->value] = $r;
        }
        return $this;
    }
}

$member = new Member('ada')->grant(Role::Admin, Role::Editor);
$canPublish = $member->role->canPublish();
