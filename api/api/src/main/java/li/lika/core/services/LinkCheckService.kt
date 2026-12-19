package li.lika.core.services

import li.lika.common.models.LinkHealth
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Service
import java.io.IOException
import java.net.ConnectException
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress
import java.net.URI
import java.net.UnknownHostException
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.net.http.HttpTimeoutException
import java.time.Duration
import javax.net.ssl.SSLException

/**
 * Tells whether the destination of a link still works, for the cleanup of dead links.
 *
 * The request leaves from the API server: addresses of private networks are never called, at every redirect,
 * so that a link cannot be used to probe the network of the server.
 */
@Service
class LinkCheckService(@Value("\${lika.link-check.allow-private:false}") private val allowPrivate: Boolean) {

    data class Result(val health: LinkHealth, val status: Int?, val reason: String)

    private val client: HttpClient = HttpClient.newBuilder()
        .followRedirects(HttpClient.Redirect.NEVER)
        .connectTimeout(TIMEOUT)
        .build()

    fun check(targetUrl: String): Result {
        var uri = runCatching { URI(targetUrl.trim()) }.getOrNull() ?: return unknown("Not a valid address")
        repeat(MAX_REDIRECTS + 1) {
            if (uri.scheme?.lowercase() !in setOf("http", "https") || uri.host.isNullOrBlank()) {
                return unknown("Not a web address: not checked")
            }
            val addresses = try {
                InetAddress.getAllByName(uri.host)
            } catch (e: UnknownHostException) {
                return Result(LinkHealth.DEAD, null, "The domain ${uri.host} does not exist")
            }
            if (!allowPrivate && addresses.any(::isPrivate)) {
                return unknown("Private network address: not checked")
            }
            val response = try {
                call(uri, "HEAD").let { head ->
                    // Some servers refuse or mishandle HEAD: ask again with GET before concluding
                    if (head.statusCode() >= 400) call(uri, "GET") else head
                }
            } catch (e: HttpTimeoutException) {
                return unknown("No answer within ${TIMEOUT.seconds} seconds")
            } catch (e: ConnectException) {
                return Result(LinkHealth.DEAD, null, "Connection refused by ${uri.host}")
            } catch (e: SSLException) {
                return unknown("Secure connection failed: ${e.message ?: "invalid certificate"}")
            } catch (e: IOException) {
                return unknown("Connection failed: ${e.message ?: e.javaClass.simpleName}")
            }
            val status = response.statusCode()
            val location = response.headers().firstValue("Location").orElse(null)
            if (status in 300..399 && location != null) {
                uri = runCatching { uri.resolve(location.replace(" ", "%20")) }.getOrNull() ?: return unknown("Invalid redirect", status)
                return@repeat
            }
            return classify(status)
        }
        return unknown("More than $MAX_REDIRECTS redirects")
    }

    private fun classify(status: Int): Result = when (status) {
        in 200..399 -> Result(LinkHealth.ALIVE, status, "Answers $status")
        401 -> Result(LinkHealth.ALIVE, status, "Answers, behind a sign-in")
        404 -> Result(LinkHealth.DEAD, status, "Page not found (404)")
        410 -> Result(LinkHealth.DEAD, status, "Page removed (410)")
        403, 429 -> unknown("The site refused the checker ($status)", status)
        in 500..599 -> unknown("Server error ($status)", status)
        else -> unknown("Answers $status", status)
    }

    private fun unknown(reason: String, status: Int? = null) = Result(LinkHealth.UNKNOWN, status, reason)

    private fun call(uri: URI, method: String): HttpResponse<*> {
        val request = HttpRequest.newBuilder(uri)
            .method(method, HttpRequest.BodyPublishers.noBody())
            .timeout(TIMEOUT)
            .header("User-Agent", USER_AGENT)
            .header("Accept", "text/html,application/xhtml+xml,*/*;q=0.8")
            .build()
        // The body is never read: closed at once, whatever its size
        return client.send(request, HttpResponse.BodyHandlers.ofInputStream()).also { it.body().close() }
    }

    companion object {
        private val TIMEOUT: Duration = Duration.ofSeconds(10)
        private const val MAX_REDIRECTS = 5
        private const val USER_AGENT = "Mozilla/5.0 (compatible; Lika link checker)"

        /** Loopback, private, link-local, carrier-grade NAT, unique local IPv6, multicast or unspecified */
        fun isPrivate(address: InetAddress): Boolean {
            if (address.isLoopbackAddress || address.isSiteLocalAddress || address.isLinkLocalAddress || address.isAnyLocalAddress || address.isMulticastAddress) {
                return true
            }
            val bytes = address.address
            return when (address) {
                is Inet4Address -> bytes[0].toInt() and 0xff == 100 && bytes[1].toInt() and 0xc0 == 64 || bytes[0].toInt() == 0
                is Inet6Address -> bytes[0].toInt() and 0xfe == 0xfc
                else -> false
            }
        }
    }
}
