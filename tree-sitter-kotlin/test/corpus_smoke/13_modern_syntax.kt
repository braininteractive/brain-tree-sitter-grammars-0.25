@file:JvmName("ModernSyntax") @file:Suppress("unused")

package sample.modern

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

sealed interface Shape {
    data class Circle(val radius: Double) : Shape
    data class Square(val side: Double) : Shape
}

@JvmInline
value class Meters(val value: Double)

fun area(shape: Shape): Double = when (shape) {
    is Shape.Circle if shape.radius == 0.0 -> 0.0
    is Shape.Circle -> 3.14 * shape.radius * shape.radius
    is Shape.Square -> shape.side * shape.side
}

fun classify(n: Int) = when (n) {
    0 -> "zero"
    else if n < 0 -> "negative"
    else -> "positive"
}

interface Logger { fun info(message: String) }

context(logger: Logger)
fun report(shape: Shape) = logger.info("area: ${area(shape)}")

fun <C> runIn(context: C, block: context(C) () -> Unit) = Unit

class Counter {
    val count: StateFlow<Int>
        field = MutableStateFlow(0)

    var label: String = ""
        @Synchronized get

        @Synchronized set(value) {
            field = value.trim()
        }
}

fun templates(id: Int, name: String): List<String> = listOf(
    $$"{\"id\": $$id, \"raw\": \"${placeholder}\"}",
    $$"""
        name: $$name
        price: $5
    """,
    """quoted "end"""",
)

fun <
    K,
    V,
> lookup(map: Map<K, V>, keys: List<K>): List<V?> = keys.map { map[it] }

fun <T : Any> nonNull(value: T & Any): T & Any = value
