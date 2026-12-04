<?php

declare(strict_types=1);

namespace App\Service;

use App\Repository\UserRepository;
use Psr\Log\LoggerInterface;
use Throwable;

class UserNotFound extends \DomainException
{
    public static function withId(int $id): self
    {
        return new self(sprintf('User %d not found', $id), 404);
    }
}

final class UserService
{
    private const MAX_RETRIES = 3;

    private static ?self $instance = null;

    public function __construct(
        private readonly UserRepository $users,
        private readonly LoggerInterface $logger,
    ) {}

    public function rename(int $id, string $name): array
    {
        $attempt = 0;
        do {
            try {
                $user = $this->users->find($id) ?? throw UserNotFound::withId($id);
                $user['name'] = trim($name);
                $this->users->save($user);
                return $user;
            } catch (UserNotFound $e) {
                $this->logger->warning($e->getMessage(), ['id' => $id]);
                throw $e;
            } catch (\PDOException | \RuntimeException $e) {
                $this->logger->error('storage error', ['exception' => $e]);
                $attempt++;
                continue;
            } catch (Throwable) {
                break;
            } finally {
                $this->logger->debug("attempt {$attempt}");
            }
        } while ($attempt < self::MAX_RETRIES);

        throw new \RuntimeException('gave up');
    }

    public function stats(array $rows): array
    {
        $out = ['count' => 0, 'sum' => 0, 'by' => []];
        foreach ($rows as ['group' => $group, 'value' => $value]) {
            $out['count']++;
            $out['sum'] += $value;
            $out['by'][$group] ??= 0;
            $out['by'][$group] += $value;
        }
        [$a, [$b, $c]] = [1, [2, 3]];
        list('x' => $x) = ['x' => $a + $b + $c];
        $out['x'] = $x;
        switch (true) {
            case $out['sum'] > 100:
                $out['size'] = 'big';
                break;
            default:
                $out['size'] = 'small';
        }
        global $config;
        $out['debug'] = isset($config['debug']) && !empty($config['debug']);
        unset($out['by']['']);
        return $out;
    }

    public static function instance(): ?self
    {
        return self::$instance;
    }
}

goto end;
echo 'skipped';
end:
print 'done';
exit(0);
