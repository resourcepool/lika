package li.lika.webapp

import com.sun.net.httpserver.HttpServer
import li.lika.common.models.LinkHealth
import li.lika.core.services.LinkCheckService
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.springframework.test.context.TestPropertySource
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket

/** Finding dead links: the API calls their destination. A local server plays the destinations. */
@TestPropertySource(properties = ["lika.link-check.allow-private=true"])
class LinkCheckTest : ApiTestSupport() {

    companion object {
        private val server: HttpServer = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
            createContext("/") { exchange ->
                val path = exchange.requestURI.path
                val (status, location) = when {
                    path == "/ok" -> 200 to null
                    path == "/gone" -> 410 to null
                    path == "/moved" -> 301 to "/ok"
                    path == "/moved-to-missing" -> 302 to "/nothing-here"
                    path == "/loop" -> 302 to "/loop"
                    path == "/no-head" -> (if (exchange.requestMethod == "HEAD") 405 else 200) to null
                    path == "/protected" -> 401 to null
                    path == "/broken" -> 503 to null
                    else -> 404 to null
                }
                location?.let { exchange.responseHeaders.add("Location", it) }
                exchange.sendResponseHeaders(status, -1)
                exchange.close()
            }
            start()
        }
        private val base = "http://127.0.0.1:${server.address.port}"

        @JvmStatic
        @AfterAll
        fun stop() = server.stop(0)
    }

    private val checker = LinkCheckService(allowPrivate = true)

    @Test
    fun `destinations are told alive, dead, or unknown`() {
        fun health(path: String) = checker.check("$base$path").health
        assertEquals(LinkHealth.ALIVE, health("/ok"))
        assertEquals(LinkHealth.ALIVE, health("/moved"))
        assertEquals(LinkHealth.ALIVE, health("/no-head"), "HEAD refused: GET decides")
        assertEquals(LinkHealth.ALIVE, health("/protected"))
        assertEquals(LinkHealth.DEAD, health("/missing"))
        assertEquals(LinkHealth.DEAD, health("/gone"))
        assertEquals(LinkHealth.DEAD, health("/moved-to-missing"))
        assertEquals(LinkHealth.UNKNOWN, health("/broken"))
        assertEquals(LinkHealth.UNKNOWN, health("/loop"))
        assertEquals(404, checker.check("$base/missing").status)
    }

    @Test
    fun `unreachable destinations are dead, other addresses are not checked`() {
        val closedPort = ServerSocket(0).use { it.localPort }
        assertEquals(LinkHealth.DEAD, checker.check("http://127.0.0.1:$closedPort/").health)
        assertEquals(LinkHealth.DEAD, checker.check("https://does-not-exist.invalid/page").health)
        assertEquals(LinkHealth.UNKNOWN, checker.check("myapp://open/item/42").health)
        assertEquals(LinkHealth.UNKNOWN, checker.check("not a url").health)
    }

    @Test
    fun `private network addresses are never called`() {
        val strict = LinkCheckService(allowPrivate = false)
        val result = strict.check("$base/ok")
        assertEquals(LinkHealth.UNKNOWN, result.health)
        assertNull(result.status)
        listOf("127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1")
            .forEach { assertTrue(LinkCheckService.isPrivate(InetAddress.getByName(it)), it) }
        listOf("8.8.8.8", "2001:4860:4860::8888").forEach { assertFalse(LinkCheckService.isPrivate(InetAddress.getByName(it)), it) }
    }

    @Test
    fun `the check of a link needs access to its domain`() {
        val domain = createDomain()
        val alive = call(ADMIN_TOKEN, post("/api/links").json(mapOf("targetUrl" to "$base/ok", "domainId" to domain.id, "slug" to unique("ok"))))!!
        val result = call(ADMIN_TOKEN, get("/api/links/${alive.id}/check"))!!
        assertEquals("alive", result["health"].asString())
        assertEquals(alive.id, result["id"].asString())
        assertEquals(200, result["status"].asInt())

        val viewer = createUser(mapOf(domain.id to "viewer"))
        assertEquals("alive", call(viewer.access, get("/api/links/${alive.id}/check"))!!["health"].asString())
        val outsider = createUser(mapOf(createDomain().id to "editor"))
        call(outsider.access, get("/api/links/${alive.id}/check"), 404)
    }
}
