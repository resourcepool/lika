package li.lika.client.http.domain

import li.lika.common.models.Domain
import li.lika.common.models.DomainCreator
import org.slf4j.LoggerFactory
import reactor.core.publisher.Flux
import reactor.core.publisher.Mono

class DomainClientMock: DomainClient {

    val logger = LoggerFactory.getLogger(javaClass)

    override fun getAll(admin: Boolean): Flux<Domain> {
        logger.info("[mock-lika-domain-account] no-Op getAll()")
        return Flux.empty()
    }

    override fun getOne(id: String): Mono<Domain> {
        logger.info("[mock-lika-domain-account] no-Op getOne()")
        return Mono.empty()
    }

    override fun create(req: DomainCreator): Mono<Domain> {
        logger.info("[mock-lika-domain-account] no-Op create()")
        return Mono.empty()
    }

    override fun deleteOne(id: String): Mono<Void> {
        logger.info("[mock-lika-domain-account] no-Op deleteOne()")
        return Mono.empty()
    }
}
