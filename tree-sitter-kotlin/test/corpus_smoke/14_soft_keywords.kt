package sample.names

class Flags {
    private var set: Int = 0
    private var open = false

    operator fun set(index: Int, value: Boolean) {
        val bit = 1 shl index
        set = if (value) set or bit else set and bit.inv()
    }

    operator fun get(index: Int): Boolean = set and (1 shl index) != 0

    fun toggle() {
        open = !open
        get(0)
    }
}

class Record(val private: Boolean, val final: String)

fun copy(record: Record): Record {
    var private = record.private
    var final = record.final
    private = !private
    final = final.uppercase()
    return Record(private, final)
}

class Query {
    var where: String? = null

    fun render(): String {
        val parts = mutableListOf<String>()
        where?.let { parts += it }
        where = null
        return parts.joinToString(" ")
    }
}

class Table { val id = 1 }

infix fun Table.get(column: Int): Int = id + column

fun insert(table: Table): Int {
    val id = table.apply {
        println("insert")
    } get 2
    val in1 = id + 1
    in1.toString()
    val task = suspend {
        id * 2
    }
    return id
}

class Adapter
    @Deprecated("use create()")
    internal constructor() {
    fun schema(name: String, dynamic: Boolean = false) = if (dynamic) name else name.lowercase()
}

enum class Speed {
    SLOW { override fun factor(): Int = 1 },
    FAST { override fun factor(): Int = 2 };

    abstract fun factor(): Int
}

fun joinAll(first: List<String?>, second: List<String?>) =
    first.zip(second, String?::plus)
