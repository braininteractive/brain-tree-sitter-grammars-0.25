"""async / await, async comprehensions, async context managers."""
import asyncio
from contextlib import asynccontextmanager


@asynccontextmanager
async def session(url: str):
    conn = await connect(url)
    try:
        yield conn
    finally:
        await conn.close()


async def ticker(limit: int):
    for i in range(limit):
        await asyncio.sleep(0)
        yield i


async def main() -> None:
    async with session("db://local") as conn, asyncio.timeout(5):
        rows = [row async for row in conn.stream() if row]
        squares = {i: i * i async for i in ticker(5)}
        results = [await fetch(x) for x in rows]
    async for value in ticker(3):
        print(value)
    async with asyncio.TaskGroup() as tg:
        task = tg.create_task(fetch(1))
    await asyncio.gather(*[fetch(n) for n in range(3)], return_exceptions=True)
    print(squares, results, task.result())


async def fetch(n: int) -> int:
    return await asyncio.to_thread(lambda: n * 2)


if __name__ == "__main__":
    asyncio.run(main())
