# Đồng hồ dự phòng thu mẫu giờ chờ USJ

Cloudflare Workers kiểm tra nhánh `stats-data` sau mốc GitHub khoảng 5 phút. Nếu khung 15 phút chưa có mẫu, Worker gọi `workflow_dispatch` của workflow hiện có. Bộ thu trên GitHub tự kiểm tra trùng lần nữa trước khi ghi. Worker chỉ có sự kiện theo lịch. Phần web tiếp tục lấy dữ liệu từ nhánh `stats-data`.

## Triển khai

1. Đăng nhập Wrangler bằng tài khoản Cloudflare sở hữu Worker. Từ thư mục này chạy `npx wrangler deploy`.
2. Tạo fine-grained PAT trên GitHub cho riêng `AnnyTony/UJP`, cấp **Actions: Read and write**, với hạn dùng qua hết 24/12/2026 giờ Nhật. Nhập trực tiếp qua `npx wrangler secret put GITHUB_DISPATCH_TOKEN` hoặc mục **Variables and Secrets** trong trang quản trị Worker.
3. Worker chạy khoảng 08:12–21:57 giờ Nhật từ 12 đến 24/12/2026. Xem **Observability** trên Cloudflare, sau đó kiểm tra lượt `workflow_dispatch` và trường `sampleSlots` trong `daily/YYYY-MM-DD.json` trên GitHub. Lượt được chấp nhận chỉ là xác nhận GitHub đã nhận lệnh.

Các mốc sau 24/12/2026 bị chặn cả trong lịch tháng 12 lẫn trong Worker. Khi kết thúc thu mẫu, thu hồi PAT và tắt Worker.

[Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/) · [Cloudflare Secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [GitHub workflow dispatch](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event)
