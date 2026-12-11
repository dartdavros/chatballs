from django.core.management.base import BaseCommand, CommandError

from chatballs.tenancy.storage_settings import current_config, probe_s3


class Command(BaseCommand):
    help = "Check that shared S3 is selected. --probe writes, reads and deletes a unique test object."

    def add_arguments(self, parser):
        parser.add_argument("--probe", action="store_true")
        parser.add_argument("--cross-node", choices=("write", "read", "remove"))
        parser.add_argument("--probe-id")
        parser.add_argument("--nonce")

    def handle(self, *args, **options):
        config = current_config()
        if not config.is_s3:
            raise CommandError("Shared S3 storage is not configured.")
        if options["cross_node"]:
            from chatballs.tenancy.cloud_media_probe import cross_node_probe

            cross_node_probe(config, options["cross_node"], options["probe_id"], options["nonce"])
            self.stdout.write("Cross-node storage command completed.")
        elif options["probe"]:
            probe_s3(config)
            self.stdout.write("Shared S3 object written, read and deleted.")
        else:
            self.stdout.write("Shared S3 configuration present. Object access has not been tested.")
