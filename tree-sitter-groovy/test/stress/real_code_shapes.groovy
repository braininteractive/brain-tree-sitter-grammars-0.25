// Synthetic: shapes common in real Groovy code (Java-style sources,
// Spock specifications, Gradle scripts, Jenkins shared libraries).
package org.example.demo

import groovy.transform.CompileStatic
import java.util.concurrent.Callable

@CompileStatic
class InventoryService implements Service {
    private static final int LIMIT = 10
    static final DEFAULT_NAME = 'stock'
    protected Repository repository
    def Logger log

    enum State { OPEN, CLOSED }

    InventoryService(final Repository repository) {
        this.repository = repository
    }

    List<Item> load(final String name) {
        final List<Item> items = new ArrayList<>()
        for (Item item : repository.findAll(name)) {
            if (item == null)
                continue
            items.add(item)
        }
        items.removeIf(i -> i.count == 0)
        return items
    }

    synchronized void reset() {
        byte[] buffer = new byte[LIMIT]
        def names = ['a', 'b'] as String[]
        Callable<String> task = new Callable<String>() {
            String call() { 'done' }
        }
        assert task.call() == 'done', 'task failed'
    }
}

class InventorySpec extends Specification {
    def service = Mock Repository

    def "loads items"() {
        given:
        def inventory = new InventoryService(service)

        when:
        def items = inventory.load('x')

        then:
        1 * service.findAll('x') >> [new Item(count: 1)]
        items.size() == 1
    }
}

dependencies {
    implementation project(':core')
    testImplementation 'org.spockframework:spock-core:2.3'
    compileOnly group: 'org.projectlombok', name: 'lombok'
}

def call(Map config = [:]) {
    def version = sh script: 'git describe --tags', returnStdout: true
    node(config.label ?: 'linux') {
        stage('Build') {
            sh "./gradlew build -Pversion=${version.trim()}"
        }
    }
}
