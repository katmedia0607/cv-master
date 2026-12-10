    // Các hồ sơ bên dưới dùng dữ liệu hoàn toàn minh họa.
    const ROLE_PRESETS = {
      fullstack: {
        name: 'NGUYỄN MINH KHÔI',
        title: 'Senior Full-Stack Software Engineer',
        email: 'developer@example.com',
        phone: '',
        location: 'Hà Nội',
        website: 'https://example.com',
        summary: 'Kỹ sư Phần mềm Full-Stack với hơn 5 năm kinh nghiệm kiến trúc và phát triển các hệ thống SaaS & FinTech chịu tải cao. Thành thạo React.js, Next.js, Node.js và AWS Cloud. Đã trực tiếp dẫn dắt đội ngũ 8 kỹ sư tối ưu hóa hiệu năng hệ thống, giảm 42% độ trễ API và phục vụ hơn 1.2 triệu người dùng hoạt động hàng tháng.',
        skills: ['React.js / Next.js', 'TypeScript', 'Node.js / NestJS', 'PostgreSQL & Redis', 'Docker & Kubernetes', 'AWS Cloud Architecture', 'Microservices', 'CI/CD GitHub Actions', 'System Design', 'Agile Scrum'],
        education: {
          school: 'Đại học Minh Họa',
          degree: 'Kỹ sư Công nghệ Thông tin (Kỹ thuật Phần mềm)',
          period: '2016 - 2021',
          gpa: 'GPA: 3.62 / 4.0 (Loại Giỏi)'
        },
        certs: 'AWS Certified Solutions Architect – Associate (2025); Google Professional Cloud Developer; IELTS 7.5 Academic',
        experiences: [
          {
            company: 'Công ty Phần mềm Minh Họa',
            role: 'Senior Full-Stack Developer (Team Lead)',
            period: '03/2023 - Hiện tại',
            bullets: [
              'Kiến trúc và tái cấu trúc nền tảng thanh toán số từ Monolith sang Microservices (Node.js, Kafka, PostgreSQL), nâng khả năng chịu tải từ 2.000 lên 12.000 giao dịch/giây (TPS).',
              'Tối ưu hóa Core Web Vitals trên ứng dụng Next.js, giúp giảm 48% thời gian tải trang đầu (LCP) và tăng 23% tỷ lệ chuyển đổi người dùng mở tài khoản mới.',
              'Thiết lập quy trình CI/CD tự động hóa kiểm thử với Docker và GitHub Actions, rút ngắn thời gian phát hành bản cập nhật từ 3 ngày xuống còn 25 phút.'
            ]
          },
          {
            company: 'Studio Ứng dụng Mẫu',
            role: 'Full-Stack Web Engineer',
            period: '06/2021 - 02/2023',
            bullets: [
              'Phát triển hệ thống Dashboard quản trị chiến dịch khuyến mãi theo thời gian thực phục vụ hơn 5.000 đối tác doanh nghiệp trên toàn quốc.',
              'Xây dựng cơ chế bộ nhớ đệm đa tầng với Redis Cluster, giúp giảm 65% truy vấn trực tiếp vào cơ sở dữ liệu trong các khung giờ Flash Sale cao điểm.'
            ]
          }
        ]
      },
      marketing: {
        name: 'TRẦN NGỌC BẢO CHÂU',
        title: 'Digital Marketing & Growth Manager',
        email: 'marketing@example.com',
        phone: '',
        location: 'TP. Hồ Chí Minh',
        website: 'https://example.com',
        summary: 'Chuyên gia Quản trị Tăng trưởng (Growth Marketing) với 6 năm kinh nghiệm điều phối các chiến dịch đa kênh (Omnichannel) trong ngành E-commerce và EdTech. Quản lý ngân sách quảng cáo trên 15 tỷ VNĐ/năm với ROAS trung bình đạt 4.8x, giúp tăng trưởng 210% doanh thu định kỳ (ARR) trong 18 tháng.',
        skills: ['Performance Marketing (Meta/Google/TikTok)', 'Growth Hacking & CRO', 'Google Analytics 4 & Looker Studio', 'CRM & Marketing Automation (HubSpot)', 'SEO & Content Strategy', 'Brand Positioning', 'A/B Testing', 'Team Leadership'],
        education: {
          school: 'Đại học Mẫu Phương Nam',
          degree: 'Cử nhân Kinh tế Đối ngoại & Marketing Quốc tế',
          period: '2016 - 2020',
          gpa: 'GPA: 3.75 / 4.0'
        },
        certs: 'Google Analytics 4 Certified; Meta Certified Media Buying Professional; HubSpot Inbound Marketing Certified',
        experiences: [
          {
            company: 'Sàn Thương mại Mẫu',
            role: 'Growth Marketing Manager',
            period: '01/2023 - Hiện tại',
            bullets: [
              'Hoạch định và triển khai chiến lược Inbound & Performance Marketing, mang về 45.000+ khách hàng tiềm năng (MQLs) và giảm 34% chi phí thu hút khách hàng (CAC).',
              'Tối ưu hóa phễu chuyển đổi Landing Page thông qua 30+ thử nghiệm A/B Testing, nâng tỷ lệ đăng ký dùng thử từ 3.2% lên 6.8%.',
              'Xây dựng hệ thống tự động hóa chăm sóc khách hàng qua Email/Zalo ZNS, tăng tỷ lệ giữ chân khách hàng (Retention Rate) thêm 28%.'
            ]
          },
          {
            company: 'Hãng Truyền thông Minh Họa',
            role: 'Senior Digital Planner',
            period: '07/2020 - 12/2022',
            bullets: [
              'Quản lý trực tiếp 12 chiến dịch ra mắt sản phẩm mới cho các thương hiệu FMCG hàng đầu, đạt tổng cộng hơn 85 triệu lượt tiếp cận tự nhiên và trả phí.',
              'Phối hợp với mạng lưới 150+ KOL/KOC triển khai chiến dịch TikTok Shop Mega Sale đạt doanh số kỷ lục 4.2 tỷ VNĐ trong 24 giờ.'
            ]
          }
        ]
      },
      finance: {
        name: 'LÊ HOÀNG NAM',
        title: 'Senior Financial Analyst (FP&A)',
        email: 'finance@example.com',
        phone: '',
        location: 'Hà Nội',
        website: 'https://example.com',
        summary: 'Chuyên viên Phân tích Tài chính Cấp cao (FP&A) với hơn 5 năm kinh nghiệm tại Big4 và Tập đoàn Đa quốc gia. Chuyên sâu về lập mô hình tài chính (Financial Modeling), dự báo dòng tiền, thẩm định đầu tư M&A và tối ưu hóa chi phí vận hành bằng Power BI & SQL.',
        skills: ['Financial Modeling (DCF, LBO)', 'FP&A & Budgeting', 'Power BI & Advanced Excel VBA', 'SQL & Python for Finance', 'IFRS & VAS Standards', 'M&A Due Diligence', 'Risk Management', 'SAP S/4HANA'],
        education: {
          school: 'Học viện Tài chính Mẫu',
          degree: 'Cử nhân Tài chính Doanh nghiệp Chất lượng cao',
          period: '2016 - 2020',
          gpa: 'GPA: 3.70 / 4.0'
        },
        certs: 'CFA Level II Passed (2025); ACCA F1-F9 Completed; FMVA® Certified Financial Modeling Analyst',
        experiences: [
          {
            company: 'Tập đoàn Tài chính Mẫu',
            role: 'Senior FP&A Specialist',
            period: '04/2022 - Hiện tại',
            bullets: [
              'Xây dựng mô hình dự báo ngân sách 5 năm cho danh mục dự án trị giá 3.500 tỷ VNĐ, nâng độ chính xác dự báo dòng tiền lên 96%.',
              'Tự động hóa hệ thống báo cáo quản trị P&L hàng tháng bằng Power BI và SQL, giúp ban giám đốc rút ngắn 70% thời gian tổng hợp dữ liệu.',
              'Phát hiện và đề xuất tái cơ cấu chi phí vận hành chuỗi cung ứng, tiết kiệm trực tiếp 18.5 tỷ VNĐ trong năm tài chính 2025.'
            ]
          }
        ]
      },
      fresher: {
        name: 'PHẠM MINH ANH',
        title: 'IT Business Analyst Fresher',
        email: 'graduate@example.com',
        phone: '',
        location: 'TP. Hồ Chí Minh',
        website: 'https://example.com',
        summary: 'Cử nhân xuất sắc ngành Hệ thống Thông tin Quản lý (MIS) với tư duy phân tích dữ liệu sắc bén và 8 tháng kinh nghiệm thực tập Business Analyst tại công ty FinTech. Thành thạo viết tài liệu SRS/BRD, vẽ quy trình BPMN/UML, truy vấn SQL và thiết kế Wireframe trên Figma.',
        skills: ['SRS / BRD Documentation', 'UML & BPMN 2.0', 'SQL & Power BI', 'Figma Wireframing', 'Agile / Jira / Confluence', 'User Stories & Acceptance Criteria', 'IELTS 7.0'],
        education: {
          school: 'Đại học Mẫu Thành Phố',
          degree: 'Cử nhân Hệ thống Thông tin Kinh doanh',
          period: '2022 - 2026',
          gpa: 'GPA: 3.68 / 4.0 (Học bổng Khuyến khích Học tập 4 kỳ)'
        },
        certs: 'ECBA (Entry Certificate in Business Analysis); Google Data Analytics Professional Certificate; IELTS 7.0',
        experiences: [
          {
            company: 'Nhóm Thanh toán Minh Họa',
            role: 'IT Business Analyst Intern',
            period: '06/2025 - 02/2026',
            bullets: [
              'Thu thập yêu cầu từ bộ phận Vận hành và biên soạn 15+ tài liệu đặc tả User Stories & Use Cases cho phân hệ quản lý đối tác thanh toán.',
              'Thiết kế 25 màn hình Prototype trên Figma và phối hợp cùng đội ngũ 6 lập trình viên nghiệm thu tính năng (UAT), giảm 30% lỗi phát sinh sau golive.'
            ]
          }
        ]
      }
    };
